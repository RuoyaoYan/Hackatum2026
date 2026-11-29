#include <napi/native_api.h>
#include <atomic>
#include <memory>
#include <string>

std::string ivonnet_score(const std::string &, const std::string &, const std::string &);

namespace {
std::atomic_flag busy = ATOMIC_FLAG_INIT;

struct Prediction {
    napi_async_work work = nullptr;
    napi_deferred deferred = nullptr;
    std::string directory, state, question;
    std::string response;
};

bool ReadString(napi_env env, napi_value value, size_t limit, std::string &out) {
    size_t length = 0;
    if (napi_get_value_string_utf8(env, value, nullptr, 0, &length) != napi_ok ||
        length == 0 || length > limit) return false;
    out.resize(length + 1);
    if (napi_get_value_string_utf8(env, value, out.data(), out.size(), &length) != napi_ok) return false;
    out.resize(length);
    return out.find('\0') == std::string::npos;
}

void Execute(napi_env, void *data) {
    auto &job = *static_cast<Prediction *>(data);
    try {
        job.response = ivonnet_score(job.directory, job.state, job.question);
    } catch (...) {
        job.response.clear();
    }
}

void Complete(napi_env env, napi_status status, void *data) {
    std::unique_ptr<Prediction> job(static_cast<Prediction *>(data));
    busy.clear();
    napi_value value;
    if (status == napi_ok && !job->response.empty()) {
        napi_create_string_utf8(env, job->response.data(), job->response.size(), &value);
        napi_resolve_deferred(env, job->deferred, value);
    } else {
        napi_create_string_utf8(env, "Local model unavailable", NAPI_AUTO_LENGTH, &value);
        napi_reject_deferred(env, job->deferred, value);
    }
    napi_delete_async_work(env, job->work);
}

napi_value Predict(napi_env env, napi_callback_info info) {
    size_t argc = 3;
    napi_value args[3], name, result;
    auto job = std::make_unique<Prediction>();
    if (napi_get_cb_info(env, info, &argc, args, nullptr, nullptr) != napi_ok || argc != 3 ||
        !ReadString(env, args[0], 512, job->directory) || !ReadString(env, args[1], 16000, job->state) ||
        !ReadString(env, args[2], 8192, job->question)) {
        napi_throw_type_error(env, nullptr, "Invalid prediction input");
        return nullptr;
    }
    if (busy.test_and_set()) {
        napi_throw_error(env, nullptr, "Local model busy");
        return nullptr;
    }
    if (napi_create_promise(env, &job->deferred, &result) != napi_ok ||
        napi_create_string_utf8(env, "CalmGuard prediction", NAPI_AUTO_LENGTH, &name) != napi_ok ||
        napi_create_async_work(env, nullptr, name, Execute, Complete, job.get(), &job->work) != napi_ok ||
        napi_queue_async_work(env, job->work) != napi_ok) {
        if (job->work) napi_delete_async_work(env, job->work);
        busy.clear();
        napi_throw_error(env, nullptr, "Could not schedule prediction");
        return nullptr;
    }
    job.release();
    return result;
}

napi_value Init(napi_env env, napi_value exports) {
    napi_property_descriptor method = {"score", nullptr, Predict, nullptr, nullptr, nullptr, napi_default, nullptr};
    return napi_define_properties(env, exports, 1, &method) == napi_ok ? exports : nullptr;
}
}
NAPI_MODULE(ivonnet, Init)

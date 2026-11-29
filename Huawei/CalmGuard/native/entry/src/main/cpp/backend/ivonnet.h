#pragma once
#include <string>

// Returns the original decision API's answers and usage. Throws on an unusable request or model.
std::string ivonnet_score(const std::string &filesDir, const std::string &state, const std::string &questionsJson);

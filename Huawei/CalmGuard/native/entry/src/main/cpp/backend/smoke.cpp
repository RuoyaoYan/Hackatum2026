#include "ivonnet.h"
#include "nlohmann/json.hpp"
#include <fstream>
#include <iostream>

int main(int argc, char **argv) {
    if (argc != 3) return 2;
    try {
        std::ifstream file(argv[2]);
        const auto request = nlohmann::ordered_json::parse(file);
        std::cout << ivonnet_score(argv[1], request.at("state").get<std::string>(), request.at("questions").dump()) << '\n';
    } catch (const std::exception &error) {
        std::cerr << error.what() << '\n';
        return 1;
    }
}

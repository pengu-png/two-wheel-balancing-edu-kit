#pragma once
#include <cmath>
#include <cstdint>

struct Drive {
  enum State { Disarmed, Armed, Running, Fallen, Emergency };
  State state = Disarmed;
  int left = 0, right = 0, limit = 0;
  float maxP = 0, maxI = 0, maxD = 0;
  bool tuned = false;
  uint32_t armedAt = 0;

  bool configure(int l, int r, int cap, float p, float i, float d) {
    if (state != Disarmed || (l != 1 && l != -1) || (r != 1 && r != -1) ||
        cap < 1 || cap > 25 || !(p > 0 && p <= 80 && i >= 0 && i <= 10 && d >= 0 && d <= 15)) return false;
    left = l;
    right = r;
    limit = cap;
    maxP = p;
    maxI = i;
    maxD = d;
    tuned = false;
    return true;
  }

  bool active() const { return state == Armed || state == Running; }
  bool upright(float angle, float rate) const {
    return std::abs(angle) <= 4 && std::abs(rate) <= 12;
  }
  bool arm(uint32_t now, float angle, float rate) {
    if (state != Disarmed || !limit || !tuned || !upright(angle, rate)) return false;
    state = Armed;
    armedAt = now;
    return true;
  }
  bool start(uint32_t now, float angle, float rate) {
    if (state != Armed || now - armedAt >= 10000 || !upright(angle, rate)) return false;
    state = Running;
    return true;
  }
  void check(uint32_t now, float angle, bool connected) {
    if (!active()) return;
    if (!connected) state = Emergency;
    else if (!(std::abs(angle) < 20)) state = Fallen;
    else if (state == Armed && now - armedAt >= 10000) state = Disarmed;
  }
  const char* label() const {
    switch (state) {
      case Armed: return "ARMED";
      case Running: return "BALANCING";
      case Fallen: return "FALLEN";
      case Emergency: return "ESTOP";
      default: return "DISARMED";
    }
  }
};

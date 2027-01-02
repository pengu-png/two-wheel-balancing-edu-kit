#include "../dry_controller.h"

#include <cassert>
#include <limits>
#include <string_view>

using dry_run::Controller;
using dry_run::ImuSample;
using dry_run::Phase;

namespace {
constexpr ImuSample kUpright{0, 0, 1, 0, -4.5f, 0};

ImuSample atPitch(float degrees) {
  const float radians = degrees * (3.14159265f / 180.0f);
  return {-std::sin(radians), 0, std::cos(radians), 0, kUpright.gy, 0};
}

Controller calibrated(float degrees = 0) {
  Controller controller;
  for (unsigned index = 0; index < dry_run::kCalibrationSamples; ++index) {
    assert(controller.phase == Phase::Calibrating);
    assert(controller.requestPct == 0);
    controller.update(atPitch(degrees), dry_run::kPeriodUs);
  }
  assert(controller.phase == Phase::Ready);
  assert(std::abs(controller.biasDps - kUpright.gy) < 0.001f);
  return controller;
}
}  // namespace

int main() {
  Controller positive = calibrated(10);
  positive.update(atPitch(10), dry_run::kPeriodUs);
  assert(positive.requestPct < -19 && positive.requestPct > -21);
  assert(positive.rateDps == 0);

  Controller negative = calibrated(-10);
  negative.update(atPitch(-10), dry_run::kPeriodUs);
  assert(negative.requestPct > 19 && negative.requestPct < 21);
  negative.update({0, 0, 1, 0, -200, 0}, dry_run::kPeriodUs);
  assert(negative.requestPct == dry_run::kOutputLimitPct);

  Controller moving;
  moving.update(kUpright, dry_run::kPeriodUs);
  moving.update(atPitch(10), dry_run::kPeriodUs);
  assert(moving.calibrationCount == 0);
  assert(moving.requestPct == 0);

  positive.update({0, 0, 0, 0, 0, 0}, dry_run::kPeriodUs);
  assert(positive.phase == Phase::Fault && positive.requestPct == 0);
  assert(std::string_view(positive.faultReason) == "IMU_INVALID");
  positive.update(kUpright, dry_run::kPeriodUs);
  assert(positive.phase == Phase::Fault && positive.requestPct == 0);

  negative.update(kUpright, 2 * dry_run::kPeriodUs);
  assert(negative.phase == Phase::Fault && negative.requestPct == 0);
  assert(std::string_view(negative.faultReason) == "TIMING");

  Controller invalid = calibrated();
  invalid.update({0, 0, 1, 0, std::numeric_limits<float>::quiet_NaN(), 0}, dry_run::kPeriodUs);
  assert(invalid.phase == Phase::Fault && invalid.requestPct == 0);

  Controller tuned = calibrated();
  assert(tuned.applyGains(0, 0, 0));
  tuned.update(atPitch(10), dry_run::kPeriodUs);
  assert(tuned.requestPct == 0);
  assert(tuned.applyGains(3, 0, 0));
  assert(!tuned.applyGains(81, 0, 0));
  assert(!tuned.applyGains(0, -1, 0));
  assert(!tuned.applyGains(0, 0, std::numeric_limits<double>::quiet_NaN()));
  tuned.update(atPitch(10), dry_run::kPeriodUs);
  assert(tuned.requestPct < 0);
  tuned.halt(true);
  tuned.halt(false);
  assert(tuned.emergencyStopped && !tuned.applyGains(1, 0, 0));
  tuned.update(atPitch(10), dry_run::kPeriodUs);
  assert(tuned.requestPct == 0 && tuned.resetRequest());
  assert(!tuned.emergencyStopped && tuned.applyGains(1, 0, 0));
  tuned.fault("TEST");
  assert(!tuned.resetRequest() && !tuned.applyGains(1, 0, 0));

  Controller reset;
  assert(reset.phase == Phase::Calibrating && reset.requestPct == 0);
}

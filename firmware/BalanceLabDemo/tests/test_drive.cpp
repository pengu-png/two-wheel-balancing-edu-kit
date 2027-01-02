#include "../drive.h"
#include <cassert>
#include <limits>

int main() {
  Drive drive;
  assert(!drive.arm(1, 0, 0));
  assert(!drive.configure(0, 1, 10, 1, 0, 0));
  assert(!drive.configure(1, 1, 26, 1, 0, 0));
  assert(!drive.configure(1, 1, 10, NAN, 0, 0));
  assert(drive.configure(-1, 1, 10, 1, 0, 0));
  assert(!drive.arm(1, 0, 0));
  drive.tuned = true;
  assert(!drive.start(2, 0, 0));
  assert(!drive.arm(1, 5, 0));
  assert(!drive.arm(1, 0, 15));
  assert(drive.arm(1, 0, 0));
  assert(!drive.configure(1, 1, 10, 1, 0, 0));
  assert(!drive.start(10001, 0, 0));
  drive.check(10001, 0, true);
  assert(drive.state == Drive::Disarmed);
  assert(drive.arm(10002, 0, 0));
  assert(drive.start(10003, 0, 0));
  drive.check(10004, 20, true);
  assert(drive.state == Drive::Fallen && !drive.arm(10005, 0, 0));
  drive.state = Drive::Disarmed;
  assert(drive.arm(UINT32_MAX - 5, 0, 0));
  assert(drive.start(1, 0, 0));
  drive.check(2, 0, false);
  assert(drive.state == Drive::Emergency && !drive.arm(3, 0, 0));
}

#include "../voltage.h"
#include <cassert>

int main() {
  uint32_t readings[16] = {};
  assert(vinMillivolts(readings) == 0);
  std::fill_n(readings, 16, 1890);
  assert(vinMillivolts(readings) == 11340);
  readings[0] = readings[3] = 0;
  readings[5] = readings[7] = 3200;
  assert(vinMillivolts(readings) == 11340);
  readings[4] = 3100;
  assert(vinMillivolts(readings) == 0);
}

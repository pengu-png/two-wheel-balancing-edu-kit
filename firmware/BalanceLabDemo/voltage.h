#pragma once
#include <algorithm>
#include <cstdint>

// PCB R4 (100k) over R3 (20k). Return zero for unavailable or clipped samples.
inline unsigned vinMillivolts(uint32_t (&mv)[16]) {
  std::sort(mv, mv + 16);
  if (!mv[2] || mv[13] >= 3100) return 0;
  uint32_t total = 0;
  for (int i = 2; i < 14; ++i) total += mv[i];
  return (total * 6 + 6) / 12;
}

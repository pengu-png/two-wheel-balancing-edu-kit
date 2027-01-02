#include "../station.h"
#include <cassert>
#include <string>

int main() {
  tuning::SetupLine line;
  auto feed=[&](std::string text) {
    for (char c:text) assert(line.feed(c)==line.MORE);
    return line.feed('\n');
  };
  assert(feed("WIFI abc def ")==line.PASSWORD);
  assert(std::string(line.data+5)=="abc def ");
  assert(feed("WIFI short")==line.INVALID);
  assert(feed("WIFI "+std::string(63,'x'))==line.PASSWORD);
  assert(feed("WIFI "+std::string(64,'x'))==line.INVALID);
  assert(feed("ARM")==line.INVALID && feed("USB")==line.USB_ONLY);
  std::string path="/"+std::string(32,'a');
  auto bytes=reinterpret_cast<const uint8_t*>(path.c_str());
  assert(tuning::matchesPath(path.c_str(),bytes,path.size()));
  assert(!tuning::matchesPath(path.c_str(),bytes,1));
  assert(!tuning::matchesPath(("/"+std::string(32,'b')).c_str(),bytes,path.size()));
}

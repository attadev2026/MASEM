# ESP32 + PZEM read-only meter

This firmware samples a PZEM-004T v3 using an ESP32 DevKit and publishes
readings every five seconds to the MASEM MQTT telemetry topic. Power is
converted from watts to kilowatts; timestamps are UTC and readings are not
retained by the broker. It has no relay, switch, or load-control code.

## Hardware and safety

- ESP32 DevKit with a supported USB data cable
- PZEM-004T v3 meter module
- A UART interface/level shifter compatible with both boards
- Appropriate insulated enclosure and strain relief for the installed meter
- A Wi-Fi network and the MASEM Mosquitto broker

Use the PZEM and ESP32 manufacturer's documentation for the exact board
revision, supply, serial levels, and installation. ESP32 GPIO is not 5 V
tolerant. Do not connect this prototype to exposed mains or install a meter in
a live panel yourself; mains measurement and enclosure installation must be
done by a qualified electrician using locally approved equipment. Validate the
meter against a known reference before relying on its readings. This prototype
is monitoring-only and is not a protection or safety device.

The default UART pins are ESP32 GPIO 16 (RX) and GPIO 17 (TX). Override them in
`include/secrets.h` only after confirming the board pinout and safe interface.

## Configure and flash

1. Install PlatformIO Core or the PlatformIO IDE extension.
2. From the project root, copy `include/secrets.example.h` to
   `include/secrets.h`.
3. Set the Wi-Fi SSID/password, broker LAN IP, device MQTT password,
   `north-campus` site, and registered ID `GW-NORTH-019`. Do not commit
   `secrets.h`.
4. Ensure the broker password file contains `GW-NORTH-019` with the same
   password and the ACL grants it write access only to its matching topic.
5. Connect the ESP32 over USB, then build and flash:

   ```powershell
   pio run -d .\iot\iot\esp32_mqtt
   pio run -d .\iot\iot\esp32_mqtt -t upload --upload-port COM3
   pio device monitor -p COM3 -b 115200
   ```

The firmware uses NTP to create timezone-qualified timestamps. It skips a
reading if the meter power value or system clock is unavailable, rather than
publishing fabricated values. Optional invalid measurements are sent as `null`
and marked `estimated`. A successful reading is published as non-retained JSON
to:

```text
masem/v1/sites/north-campus/devices/GW-NORTH-019/telemetry
```

The Python collector validates the message, forwards it with the API ingest
token, and the API stores it only for a registered device. Sign in to MASEM and
open **IoT Monitor** to see saved readings. Local Mosquitto credentials are
authenticated but the local demo listener does not use TLS; bind it only to a
trusted private LAN, restrict it with a firewall, and never expose port 1883 to
the public internet. Use a TLS-enabled broker and the production collector
settings outside a trusted local network.

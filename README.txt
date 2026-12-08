Control the lights, outlets, heating, meters, elevator call and doorphone bell of a Korean apartment wallpad from Homey.

How it works:
Korean apartment wallpad RS485 bus  <->  EW11 (RS485-to-Wi-Fi/Ethernet gateway, TCP server mode)  <->  Homey (this app, local TCP)

No cloud, no MQTT broker and no Home Assistant needed. The app connects straight to the EW11 on your local network. Homey Pro (local apps) only.

IMPORTANT - supported protocol:
RS485 is only the physical layer; every wallpad vendor and apartment complex uses its own protocol. This app currently supports the Ezville (GS Xi) style protocol (0xF7 header, xor+add checksum) and has been verified on a real complex. Other wallpads (Samsung SDS, Commax, Kocom, Bestin, ...) are NOT supported yet.

What you need:
- An EW11 (or compatible RS485-to-TCP converter) wired to the wallpad RS485 bus, in transparent TCP server mode with the same baud rate as the bus (usually 9600 8N1)
- A fixed IP address for the EW11
- Enter the EW11 IP and port (default 8899) in the app settings, then add your devices

Devices: lights, outlets (with power), heating (target/current temperature, away mode), meters (power, energy, water, gas, wallpad clock), elevator call, gas valve (close only) and doorphone bell (detection only - opening the door is intentionally not supported).

Unofficial app, not affiliated with any wallpad manufacturer or construction company. Use physical controls such as the gas valve and elevator call at your own risk.

Credits: the configuration format and Ezville protocol notes follow the Home Assistant project homenet2mqtt (github.com/wooooooooooook/homenet2mqtt). This app is a new, independent implementation for Homey.

#!/usr/bin/env python3
"""A fake UPower on a private system bus, for trying battery features in the nested niri
(scripts/dev-nested.sh) on a machine without a laptop battery or battery-reporting peripherals:
5.48 charge limit (EnableChargeThreshold) and 5.5 peripheral battery row + warnings.

Needs python-dbusmock (not packaged on Arch): a venv that sees the system dbus-python, e.g.
  uv venv --system-site-packages ~/.cache/hoangducdt-dev/dbusmock-venv
  VIRTUAL_ENV=~/.cache/hoangducdt-dev/dbusmock-venv uv pip install python-dbusmock
  PY=~/.cache/hoangducdt-dev/dbusmock-venv/bin/python

Use (DIR: any empty directory, it holds the bus socket and the pids):
  $PY -I dev/upower-mock.py start DIR            # bus + mock + laptop battery BAT0 (charge thresholds 75/80)
  SELL_NESTED_SYSTEM_BUS="unix:path=DIR/bus" scripts/dev-nested.sh   # nested shell on that bus
  $PY -I dev/upower-mock.py DIR mouse 40         # add / update a Bluetooth mouse at 40 %
  $PY -I dev/upower-mock.py DIR mouse            # remove it
  $PY -I dev/upower-mock.py DIR battery 12       # laptop battery level
  $PY -I dev/upower-mock.py DIR deny 1           # EnableChargeThreshold fails like a polkit refusal (0: allowed)
  $PY -I dev/upower-mock.py DIR show             # the battery's charge properties + devices
  $PY -I dev/upower-mock.py stop DIR
Every call to EnableChargeThreshold is logged in DIR/calls.log.
"""
import os
import signal
import subprocess
import sys
import time

import dbus

BUS = "org.freedesktop.UPower"
MAIN = "/org/freedesktop/UPower"
DEV = "org.freedesktop.UPower.Device"
MOCK = "org.freedesktop.DBus.Mock"
BAT = MAIN + "/devices/battery_BAT0"
MOUSE = MAIN + "/devices/mouse_dev_mock"
DISPLAY = MAIN + "/devices/DisplayDevice"


def full(props):
    """Every property a real UPower device has (Quickshell waits for all before `ready`)."""
    base = {
        "NativePath": "", "Vendor": "", "Model": "", "Serial": "", "UpdateTime": dbus.UInt64(int(time.time())),
        "Type": dbus.UInt32(0), "PowerSupply": False, "HasHistory": False, "HasStatistics": False,
        "Online": False, "Energy": dbus.Double(0), "EnergyEmpty": dbus.Double(0), "EnergyFull": dbus.Double(0),
        "EnergyFullDesign": dbus.Double(0), "EnergyRate": dbus.Double(0), "Voltage": dbus.Double(0),
        "ChargeCycles": dbus.Int32(-1), "Luminosity": dbus.Double(0), "TimeToEmpty": dbus.Int64(0),
        "TimeToFull": dbus.Int64(0), "Percentage": dbus.Double(0), "Temperature": dbus.Double(0),
        "IsPresent": False, "State": dbus.UInt32(0), "IsRechargeable": False, "Capacity": dbus.Double(100),
        "Technology": dbus.UInt32(0), "WarningLevel": dbus.UInt32(1), "BatteryLevel": dbus.UInt32(1),
        "IconName": "", "ChargeStartThreshold": dbus.UInt32(0), "ChargeEndThreshold": dbus.UInt32(100),
        "ChargeThresholdEnabled": False, "ChargeThresholdSupported": False,
        "VoltageMinDesign": dbus.Double(0), "VoltageMaxDesign": dbus.Double(0), "CapacityLevel": "",
    }
    base.update(props)
    return dbus.Dictionary(base, signature="sv")


def bus(d):
    return dbus.bus.BusConnection("unix:path=" + os.path.join(d, "bus"))


def mock(b, path):
    return dbus.Interface(b.get_object(BUS, path), MOCK)


def start(d):
    os.makedirs(d, exist_ok=True)
    sock = os.path.join(d, "bus")
    daemon = subprocess.Popen(["dbus-daemon", "--session", "--nofork", "--address=unix:path=" + sock],
                              start_new_session=True)
    for _ in range(50):
        if os.path.exists(sock):
            break
        time.sleep(0.1)
    env = dict(os.environ, DBUS_SYSTEM_BUS_ADDRESS="unix:path=" + sock)
    m = subprocess.Popen([sys.executable, "-I", "-m", "dbusmock", "--system", "--template", "upower",
                          "-p", '{"DaemonVersion": "1.90.6", "OnBattery": true}'],
                         env=env, start_new_session=True, stdout=subprocess.DEVNULL)
    with open(os.path.join(d, "pids"), "w") as f:
        f.write(f"{daemon.pid} {m.pid}\n")
    b = bus(d)
    for _ in range(50):
        if b.name_has_owner(BUS):
            break
        time.sleep(0.1)
    main = mock(b, MAIN)
    battery = {
        "NativePath": "BAT0", "Vendor": "Mock", "Model": "Mock Battery",
        "Type": dbus.UInt32(2), "PowerSupply": True, "IsPresent": True, "IsRechargeable": True,
        "State": dbus.UInt32(2), "BatteryLevel": dbus.UInt32(1), "WarningLevel": dbus.UInt32(1),
        "Percentage": dbus.Double(64.0), "TimeToEmpty": dbus.Int64(7200),
        "TimeToFull": dbus.Int64(0), "Energy": dbus.Double(32.0), "EnergyFull": dbus.Double(50.0),
        "ChargeThresholdSupported": True, "ChargeThresholdEnabled": False,
        "ChargeStartThreshold": dbus.UInt32(75), "ChargeEndThreshold": dbus.UInt32(80),
    }
    log = os.path.join(d, "calls.log")
    code = (f"with open({log!r}, 'a') as f: f.write('EnableChargeThreshold ' + str(bool(args[0])) + '\\n')\n"
            f"if self.Get({MOCK!r}, 'Deny'): raise dbus.exceptions.DBusException("
            "'Not authorized to enable charge threshold', name='org.freedesktop.UPower.PermissionDenied')\n"
            f"self.Set({DEV!r}, 'ChargeThresholdEnabled', dbus.Boolean(args[0]))")
    main.AddObject(BAT, DEV, full(battery), [("Refresh", "", "", ""), ("EnableChargeThreshold", "b", "", code)])
    mock(b, BAT).AddProperty(MOCK, "Deny", False)
    main.EmitSignal(BUS, "DeviceAdded", "o", [BAT])
    display = full({"Type": dbus.UInt32(2), "PowerSupply": True, "State": dbus.UInt32(2), "Percentage": dbus.Double(64.0),
                    "IsPresent": True, "TimeToEmpty": dbus.Int64(7200), "Energy": dbus.Double(32.0),
                    "EnergyFull": dbus.Double(50.0), "IconName": "battery-good-symbolic"})
    main.RemoveObject(DISPLAY)   # (the template's has only a few properties)
    main.AddObject(DISPLAY, DEV, display, [("Refresh", "", "", "")])
    print("unix:path=" + sock)


def stop(d):
    try:
        with open(os.path.join(d, "pids")) as f:
            pids = f.read().split()
    except OSError:
        return
    for p in pids:
        try:
            os.kill(int(p), signal.SIGTERM)
        except (ProcessLookupError, ValueError):
            pass
    os.remove(os.path.join(d, "pids"))


def main():
    a = sys.argv[1:]
    if len(a) == 2 and a[0] in ("start", "stop"):
        return start(a[1]) if a[0] == "start" else stop(a[1])
    if len(a) < 2:
        sys.exit(__doc__)
    d, cmd, rest = a[0], a[1], a[2:]
    b = bus(d)
    main_obj = mock(b, MAIN)
    if cmd == "mouse":
        exists = MOUSE in [str(p) for p in dbus.Interface(b.get_object(BUS, MAIN), BUS).EnumerateDevices()]
        if not rest:
            if exists:
                main_obj.RemoveObject(MOUSE)
                main_obj.EmitSignal(BUS, "DeviceRemoved", "o", [MOUSE])
        elif exists:
            mock(b, MOUSE).UpdateProperties(DEV, {"Percentage": dbus.Double(float(rest[0]))})
        else:
            main_obj.AddObject(MOUSE, DEV, full({
                "NativePath": "/org/bluez/hci0/dev_MOCK", "Model": "Mock Mouse", "Type": dbus.UInt32(5),
                "PowerSupply": False, "IsPresent": True, "State": dbus.UInt32(2),
                "BatteryLevel": dbus.UInt32(1), "WarningLevel": dbus.UInt32(1),
                "Percentage": dbus.Double(float(rest[0]))}), [("Refresh", "", "", "")])
            main_obj.EmitSignal(BUS, "DeviceAdded", "o", [MOUSE])
    elif cmd == "battery":
        for p in (BAT, DISPLAY):
            mock(b, p).UpdateProperties(DEV, {"Percentage": dbus.Double(float(rest[0]))})
    elif cmd == "deny":
        mock(b, BAT).UpdateProperties(MOCK, {"Deny": rest[0] == "1"})
    elif cmd == "show":
        props = dbus.Interface(b.get_object(BUS, BAT), dbus.PROPERTIES_IFACE)
        for k in ("ChargeThresholdSupported", "ChargeThresholdEnabled", "ChargeStartThreshold", "ChargeEndThreshold", "Percentage"):
            print(k, props.Get(DEV, k))
        print("devices", [str(p) for p in dbus.Interface(b.get_object(BUS, MAIN), BUS).EnumerateDevices()])
    else:
        sys.exit(__doc__)


if __name__ == "__main__":
    main()

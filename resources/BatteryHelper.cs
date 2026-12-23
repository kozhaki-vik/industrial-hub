// =========================================================================================
// Industrial Hub - Safe Wireless Battery Monitor Native Helper
// -----------------------------------------------------------------------------------------
// 100% Antivirus / SignPath / EasyAntiCheat safe:
// - Zero kernel drivers, zero process injection, zero global hooks, zero input capture.
// - Uses only standard Win32 SetupAPI, CfgMgr32, BluetoothAPIs (BLE GATT read-only),
//   and HidD/HidP read-only metadata + whitelisted vendor telemetry HID collections.
// - Never opens standard Mouse (0x01/0x02) or Keyboard (0x01/0x06) input collections.
// - Strictly bounded overlapped I/O and per-provider thread timeouts.
// =========================================================================================

using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Globalization;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;

namespace IndustrialHubBattery {
    public class BatteryDeviceInfo {
        public string DeviceId;
        public string Name;
        public string Type;
        public int BatteryLevel;
        public bool IsCharging;
        public string ConnectionType;
        public string Provider;
        public string Vendor;
        public string Vid;
        public string Pid;
    }

    public interface IBatteryProvider {
        string Name { get; }
        int TimeoutMs { get; }
        List<BatteryDeviceInfo> Query();
    }

    internal static class NativeWin32 {
        public const uint DIGCF_DEFAULT = 0x00000001;
        public const uint DIGCF_PRESENT = 0x00000002;
        public const uint DIGCF_ALLCLASSES = 0x00000004;
        public const uint DIGCF_DEVICEINTERFACE = 0x00000010;

        public const uint DEVPROP_TYPE_BYTE = 0x00000003;
        public const uint DEVPROP_TYPE_UINT32 = 0x00000007;
        public const uint DEVPROP_TYPE_GUID = 0x0000000D;
        public const uint DEVPROP_TYPE_BOOLEAN = 0x00000011;
        public const uint DEVPROP_TYPE_STRING = 0x00000012;
        public const uint DEVPROP_TYPE_STRING_LIST = 0x00002012;

        public const uint GENERIC_READ = 0x80000000;
        public const uint GENERIC_WRITE = 0x40000000;
        public const uint FILE_SHARE_READ = 0x00000001;
        public const uint FILE_SHARE_WRITE = 0x00000002;
        public const uint OPEN_EXISTING = 3;
        public const uint FILE_FLAG_OVERLAPPED = 0x40000000;

        public const uint WAIT_OBJECT_0 = 0x00000000;
        public const int ERROR_IO_PENDING = 997;

        public const uint BLUETOOTH_GATT_FLAG_NONE = 0x00000000;
        public const uint BLUETOOTH_GATT_FLAG_FORCE_READ_FROM_CACHE = 0x00000008;

        public const int HIDP_STATUS_SUCCESS = 0x00110000;

        public static readonly IntPtr INVALID_HANDLE_VALUE = new IntPtr(-1);

        [StructLayout(LayoutKind.Sequential)]
        public struct DEVPROPKEY {
            public Guid fmtid;
            public uint pid;
            public DEVPROPKEY(Guid g, uint p) {
                fmtid = g;
                pid = p;
            }
        }

        [StructLayout(LayoutKind.Sequential)]
        public struct SP_DEVINFO_DATA {
            public uint cbSize;
            public Guid ClassGuid;
            public uint DevInst;
            public IntPtr Reserved;
        }

        [StructLayout(LayoutKind.Sequential)]
        public struct SP_DEVICE_INTERFACE_DATA {
            public uint cbSize;
            public Guid InterfaceClassGuid;
            public uint Flags;
            public IntPtr Reserved;
        }

        [StructLayout(LayoutKind.Sequential)]
        public struct HIDD_ATTRIBUTES {
            public int Size;
            public ushort VendorID;
            public ushort ProductID;
            public ushort VersionNumber;
        }

        [StructLayout(LayoutKind.Sequential)]
        public struct HIDP_CAPS {
            public ushort Usage;
            public ushort UsagePage;
            public ushort InputReportByteLength;
            public ushort OutputReportByteLength;
            public ushort FeatureReportByteLength;
            [MarshalAs(UnmanagedType.ByValArray, SizeConst = 17)]
            public ushort[] Reserved;
            public ushort NumberLinkCollectionNodes;
            public ushort NumberInputButtonCaps;
            public ushort NumberInputValueCaps;
            public ushort NumberInputDataIndices;
            public ushort NumberOutputButtonCaps;
            public ushort NumberOutputValueCaps;
            public ushort NumberOutputDataIndices;
            public ushort NumberFeatureButtonCaps;
            public ushort NumberFeatureValueCaps;
            public ushort NumberFeatureDataIndices;
        }

        [StructLayout(LayoutKind.Sequential)]
        public struct HIDP_VALUE_CAPS {
            public ushort UsagePage;
            public byte ReportID;
            [MarshalAs(UnmanagedType.U1)]
            public bool IsAlias;
            public ushort BitField;
            public ushort LinkCollection;
            public ushort LinkUsage;
            public ushort LinkUsagePage;
            [MarshalAs(UnmanagedType.U1)]
            public bool IsRange;
            [MarshalAs(UnmanagedType.U1)]
            public bool IsStringRange;
            [MarshalAs(UnmanagedType.U1)]
            public bool IsDesignatorRange;
            [MarshalAs(UnmanagedType.U1)]
            public bool IsAbsolute;
            [MarshalAs(UnmanagedType.U1)]
            public bool HasNull;
            public byte Reserved;
            public ushort BitSize;
            public ushort ReportCount;
            [MarshalAs(UnmanagedType.ByValArray, SizeConst = 5)]
            public ushort[] Reserved2;
            public uint UnitsExp;
            public uint Units;
            public int LogicalMin;
            public int LogicalMax;
            public int PhysicalMin;
            public int PhysicalMax;
            // Union: Range / NotRange (first ushort is UsageMin / Usage)
            public ushort UsageMin;
            public ushort UsageMax;
            public ushort StringMin;
            public ushort StringMax;
            public ushort DesignatorMin;
            public ushort DesignatorMax;
            public ushort DataIndexMin;
            public ushort DataIndexMax;
        }

        [StructLayout(LayoutKind.Explicit)]
        public struct BTH_LE_UUID_VALUE {
            [FieldOffset(0)]
            public ushort ShortUuid;
            [FieldOffset(0)]
            public Guid LongUuid;
        }

        [StructLayout(LayoutKind.Sequential)]
        public struct BTH_LE_UUID {
            [MarshalAs(UnmanagedType.U1)]
            public bool IsShortUuid;
            public BTH_LE_UUID_VALUE Value;
        }

        [StructLayout(LayoutKind.Sequential)]
        public struct BTH_LE_GATT_CHARACTERISTIC {
            public ushort ServiceHandle;
            public BTH_LE_UUID CharacteristicUuid;
            public ushort AttributeHandle;
            public ushort CharacteristicValueHandle;
            [MarshalAs(UnmanagedType.U1)]
            public bool IsBroadcastable;
            [MarshalAs(UnmanagedType.U1)]
            public bool IsReadable;
            [MarshalAs(UnmanagedType.U1)]
            public bool IsWritable;
            [MarshalAs(UnmanagedType.U1)]
            public bool IsWritableWithoutResponse;
            [MarshalAs(UnmanagedType.U1)]
            public bool IsSignedWritable;
            [MarshalAs(UnmanagedType.U1)]
            public bool IsNotifiable;
            [MarshalAs(UnmanagedType.U1)]
            public bool IsIndicatable;
            [MarshalAs(UnmanagedType.U1)]
            public bool HasExtendedProperties;
        }

        [StructLayout(LayoutKind.Sequential)]
        public struct NATIVE_OVERLAPPED {
            public IntPtr InternalLow;
            public IntPtr InternalHigh;
            public int OffsetLow;
            public int OffsetHigh;
            public IntPtr EventHandle;
        }

        public static readonly DEVPROPKEY DEVPKEY_Device_DeviceDesc = new DEVPROPKEY(new Guid("A45C254E-DF1C-4EFD-8020-67D146A850E0"), 2);
        public static readonly DEVPROPKEY DEVPKEY_Device_HardwareIds = new DEVPROPKEY(new Guid("A45C254E-DF1C-4EFD-8020-67D146A850E0"), 3);
        public static readonly DEVPROPKEY DEVPKEY_Device_CompatibleIds = new DEVPROPKEY(new Guid("A45C254E-DF1C-4EFD-8020-67D146A850E0"), 4);
        public static readonly DEVPROPKEY DEVPKEY_Device_Class = new DEVPROPKEY(new Guid("A45C254E-DF1C-4EFD-8020-67D146A850E0"), 9);
        public static readonly DEVPROPKEY DEVPKEY_Device_ClassGuid = new DEVPROPKEY(new Guid("A45C254E-DF1C-4EFD-8020-67D146A850E0"), 10);
        public static readonly DEVPROPKEY DEVPKEY_Device_FriendlyName = new DEVPROPKEY(new Guid("A45C254E-DF1C-4EFD-8020-67D146A850E0"), 14);
        public static readonly DEVPROPKEY DEVPKEY_Device_BusReportedDeviceDesc = new DEVPROPKEY(new Guid("540B947E-8B40-45BC-A8A2-6A0B894CBDA2"), 4);
        public static readonly DEVPROPKEY DEVPKEY_Device_ProblemCode = new DEVPROPKEY(new Guid("4340A6C5-93FA-4706-972C-7B648008A5A7"), 3);
        public static readonly DEVPROPKEY DEVPKEY_Device_ContainerId = new DEVPROPKEY(new Guid("8C7ED206-3F8A-4827-B3AB-AE9E1FAEFC6C"), 2);
        public static readonly DEVPROPKEY DEVPKEY_Device_InstanceId = new DEVPROPKEY(new Guid("78C34FC8-104A-4ACA-9EA4-524D52996E57"), 256);
        public static readonly DEVPROPKEY DEVPKEY_Device_IsConnected = new DEVPROPKEY(new Guid("83DA6326-97A6-4088-9453-A1923F573B29"), 15);
        public static readonly DEVPROPKEY DEVPKEY_Bluetooth_DeviceAddress = new DEVPROPKEY(new Guid("2BD67D8B-8BEB-48D5-87E0-6CDA3428040A"), 1);
        public static readonly DEVPROPKEY DEVPKEY_Bluetooth_ClassOfDevice = new DEVPROPKEY(new Guid("2BD67D8B-8BEB-48D5-87E0-6CDA3428040A"), 10);
        public static readonly DEVPROPKEY DEVPKEY_Bluetooth_Battery = new DEVPROPKEY(new Guid("104EA319-6EE2-4701-BD47-8DDBF425BBE5"), 2);
        public static readonly DEVPROPKEY DEVPKEY_Bluetooth_BatteryCharging = new DEVPROPKEY(new Guid("104EA319-6EE2-4701-BD47-8DDBF425BBE5"), 3);

        public static readonly Guid GUID_BLE_BATTERY_SERVICE = new Guid("0000180F-0000-1000-8000-00805F9B34FB");
        public static readonly Guid CLASS_GUID_MOUSE = new Guid("4D36E96F-E325-11CE-BFC1-08002BE10318");
        public static readonly Guid CLASS_GUID_KEYBOARD = new Guid("4D36E96B-E325-11CE-BFC1-08002BE10318");
        public static readonly Guid CLASS_GUID_MEDIA = new Guid("4D36E96C-E325-11CE-BFC1-08002BE10318");
        public static readonly Guid CLASS_GUID_AUDIOENDPOINT = new Guid("C166523C-FE0C-4A94-A586-F1A80CFBBF3E");

        [DllImport("setupapi.dll", CharSet = CharSet.Unicode, SetLastError = true)]
        public static extern IntPtr SetupDiGetClassDevsW(IntPtr ClassGuid, string Enumerator, IntPtr hwndParent, uint Flags);

        [DllImport("setupapi.dll", CharSet = CharSet.Unicode, SetLastError = true)]
        public static extern IntPtr SetupDiGetClassDevsW(ref Guid ClassGuid, string Enumerator, IntPtr hwndParent, uint Flags);

        [DllImport("setupapi.dll", SetLastError = true)]
        public static extern bool SetupDiDestroyDeviceInfoList(IntPtr DeviceInfoSet);

        [DllImport("setupapi.dll", SetLastError = true)]
        public static extern bool SetupDiEnumDeviceInfo(IntPtr DeviceInfoSet, uint MemberIndex, ref SP_DEVINFO_DATA DeviceInfoData);

        [DllImport("setupapi.dll", CharSet = CharSet.Unicode, SetLastError = true)]
        public static extern bool SetupDiGetDevicePropertyW(
            IntPtr DeviceInfoSet,
            ref SP_DEVINFO_DATA DeviceInfoData,
            ref DEVPROPKEY PropertyKey,
            out uint PropertyType,
            byte[] PropertyBuffer,
            uint PropertyBufferSize,
            out uint RequiredSize,
            uint Flags);

        [DllImport("setupapi.dll", SetLastError = true)]
        public static extern bool SetupDiEnumDeviceInterfaces(
            IntPtr DeviceInfoSet,
            IntPtr DeviceInfoData,
            ref Guid InterfaceClassGuid,
            uint MemberIndex,
            ref SP_DEVICE_INTERFACE_DATA DeviceInterfaceData);

        [DllImport("setupapi.dll", CharSet = CharSet.Unicode, SetLastError = true)]
        public static extern bool SetupDiGetDeviceInterfaceDetailW(
            IntPtr DeviceInfoSet,
            ref SP_DEVICE_INTERFACE_DATA DeviceInterfaceData,
            IntPtr DeviceInterfaceDetailData,
            uint DeviceInterfaceDetailDataSize,
            out uint RequiredSize,
            ref SP_DEVINFO_DATA DeviceInfoData);

        [DllImport("setupapi.dll", CharSet = CharSet.Unicode, SetLastError = true)]
        public static extern bool SetupDiGetDeviceInterfaceDetailW(
            IntPtr DeviceInfoSet,
            ref SP_DEVICE_INTERFACE_DATA DeviceInterfaceData,
            IntPtr DeviceInterfaceDetailData,
            uint DeviceInterfaceDetailDataSize,
            out uint RequiredSize,
            IntPtr DeviceInfoData);

        [DllImport("hid.dll")]
        public static extern void HidD_GetHidGuid(out Guid HidGuid);

        [DllImport("hid.dll", SetLastError = true)]
        public static extern bool HidD_GetAttributes(IntPtr HidDeviceObject, ref HIDD_ATTRIBUTES Attributes);

        [DllImport("hid.dll", SetLastError = true)]
        public static extern bool HidD_GetPreparsedData(IntPtr HidDeviceObject, out IntPtr PreparsedData);

        [DllImport("hid.dll", SetLastError = true)]
        public static extern bool HidD_FreePreparsedData(IntPtr PreparsedData);

        [DllImport("hid.dll", SetLastError = true)]
        public static extern int HidP_GetCaps(IntPtr PreparsedData, out HIDP_CAPS Capabilities);

        [DllImport("hid.dll", SetLastError = true)]
        public static extern int HidP_GetValueCaps(int ReportType, [Out] HIDP_VALUE_CAPS[] ValueCaps, ref ushort ValueCapsLength, IntPtr PreparsedData);

        [DllImport("hid.dll", SetLastError = true)]
        public static extern int HidP_GetUsageValue(int ReportType, ushort UsagePage, ushort LinkCollection, ushort Usage, out uint UsageValue, IntPtr PreparsedData, byte[] Report, uint ReportLength);

        [DllImport("hid.dll", SetLastError = true)]
        public static extern bool HidD_GetFeature(IntPtr HidDeviceObject, byte[] ReportBuffer, uint ReportBufferLength);

        [DllImport("hid.dll", SetLastError = true)]
        public static extern bool HidD_SetFeature(IntPtr HidDeviceObject, byte[] ReportBuffer, uint ReportBufferLength);

        [DllImport("hid.dll", SetLastError = true)]
        public static extern bool HidD_GetInputReport(IntPtr HidDeviceObject, byte[] ReportBuffer, uint ReportBufferLength);

        [DllImport("hid.dll", SetLastError = true)]
        public static extern bool HidD_SetOutputReport(IntPtr HidDeviceObject, byte[] ReportBuffer, uint ReportBufferLength);

        [DllImport("hid.dll", SetLastError = true)]
        public static extern bool HidD_FlushQueue(IntPtr HidDeviceObject);

        [DllImport("hid.dll", CharSet = CharSet.Unicode, SetLastError = true)]
        public static extern bool HidD_GetProductString(IntPtr HidDeviceObject, byte[] Buffer, uint BufferLength);

        [DllImport("hid.dll", CharSet = CharSet.Unicode, SetLastError = true)]
        public static extern bool HidD_GetManufacturerString(IntPtr HidDeviceObject, byte[] Buffer, uint BufferLength);

        [DllImport("hid.dll", CharSet = CharSet.Unicode, SetLastError = true)]
        public static extern bool HidD_GetSerialNumberString(IntPtr HidDeviceObject, byte[] Buffer, uint BufferLength);

        [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
        public static extern IntPtr CreateFileW(
            string lpFileName,
            uint dwDesiredAccess,
            uint dwShareMode,
            IntPtr lpSecurityAttributes,
            uint dwCreationDisposition,
            uint dwFlagsAndAttributes,
            IntPtr hTemplateFile);

        [DllImport("kernel32.dll", SetLastError = true)]
        public static extern bool CloseHandle(IntPtr hObject);

        [DllImport("kernel32.dll", SetLastError = true)]
        public static extern IntPtr CreateEventW(IntPtr lpEventAttributes, bool bManualReset, bool bInitialState, string lpName);

        [DllImport("kernel32.dll", SetLastError = true)]
        public static extern bool ResetEvent(IntPtr hEvent);

        [DllImport("kernel32.dll", SetLastError = true)]
        public static extern uint WaitForSingleObject(IntPtr hHandle, uint dwMilliseconds);

        [DllImport("kernel32.dll", SetLastError = true)]
        public static extern bool CancelIoEx(IntPtr hFile, IntPtr lpOverlapped);

        [DllImport("kernel32.dll", SetLastError = true)]
        public static extern bool GetOverlappedResult(IntPtr hFile, IntPtr lpOverlapped, out uint lpNumberOfBytesTransferred, bool bWait);

        [DllImport("kernel32.dll", SetLastError = true)]
        public static extern bool ReadFile(IntPtr hFile, IntPtr lpBuffer, uint nNumberOfBytesToRead, out uint lpNumberOfBytesRead, IntPtr lpOverlapped);

        [DllImport("kernel32.dll", SetLastError = true)]
        public static extern bool WriteFile(IntPtr hFile, IntPtr lpBuffer, uint nNumberOfBytesToWrite, out uint lpNumberOfBytesWritten, IntPtr lpOverlapped);

        [DllImport("BluetoothAPIs.dll", SetLastError = true)]
        public static extern int BluetoothGATTGetCharacteristics(
            IntPtr hDevice,
            IntPtr Service,
            ushort CharacteristicsBufferCount,
            [Out] BTH_LE_GATT_CHARACTERISTIC[] CharacteristicsBuffer,
            out ushort CharacteristicsBufferActual,
            uint Flags);

        [DllImport("BluetoothAPIs.dll", SetLastError = true)]
        public static extern int BluetoothGATTGetCharacteristicValue(
            IntPtr hDevice,
            ref BTH_LE_GATT_CHARACTERISTIC Characteristic,
            uint CharacteristicValueDataSize,
            IntPtr CharacteristicValue,
            out ushort CharacteristicValueSizeRequired,
            uint Flags);

        public static string GetDevicePropertyString(IntPtr devInfoSet, ref SP_DEVINFO_DATA devInfoData, DEVPROPKEY key) {
            uint propType = 0;
            uint required = 0;
            SetupDiGetDevicePropertyW(devInfoSet, ref devInfoData, ref key, out propType, null, 0, out required, 0);
            if (required == 0 || required > 4096) return null;
            byte[] buf = new byte[required];
            if (!SetupDiGetDevicePropertyW(devInfoSet, ref devInfoData, ref key, out propType, buf, required, out required, 0)) {
                return null;
            }
            if (propType != DEVPROP_TYPE_STRING) return null;
            return Encoding.Unicode.GetString(buf).TrimEnd('\0').Trim();
        }

        public static string[] GetDevicePropertyStringList(IntPtr devInfoSet, ref SP_DEVINFO_DATA devInfoData, DEVPROPKEY key) {
            uint propType = 0;
            uint required = 0;
            SetupDiGetDevicePropertyW(devInfoSet, ref devInfoData, ref key, out propType, null, 0, out required, 0);
            if (required == 0 || required > 16384) return new string[0];
            byte[] buf = new byte[required];
            if (!SetupDiGetDevicePropertyW(devInfoSet, ref devInfoData, ref key, out propType, buf, required, out required, 0)) {
                return new string[0];
            }
            if (propType != DEVPROP_TYPE_STRING_LIST && propType != DEVPROP_TYPE_STRING) return new string[0];
            string raw = Encoding.Unicode.GetString(buf);
            string[] parts = raw.Split(new char[] { '\0' }, StringSplitOptions.RemoveEmptyEntries);
            List<string> list = new List<string>();
            for (int i = 0; i < parts.Length; i++) {
                string trimmed = parts[i].Trim();
                if (!string.IsNullOrEmpty(trimmed)) list.Add(trimmed);
            }
            return list.ToArray();
        }

        public static bool TryGetDevicePropertyByte(IntPtr devInfoSet, ref SP_DEVINFO_DATA devInfoData, DEVPROPKEY key, out byte value) {
            value = 0;
            uint propType = 0;
            uint required = 0;
            byte[] buf = new byte[4];
            if (!SetupDiGetDevicePropertyW(devInfoSet, ref devInfoData, ref key, out propType, buf, (uint)buf.Length, out required, 0)) {
                return false;
            }
            if (propType == DEVPROP_TYPE_BYTE && required >= 1) {
                value = buf[0];
                return true;
            }
            if (propType == DEVPROP_TYPE_UINT32 && required >= 4) {
                uint v = BitConverter.ToUInt32(buf, 0);
                if (v <= 255) {
                    value = (byte)v;
                    return true;
                }
            }
            return false;
        }

        public static bool TryGetDevicePropertyBool(IntPtr devInfoSet, ref SP_DEVINFO_DATA devInfoData, DEVPROPKEY key, out bool value) {
            value = false;
            uint propType = 0;
            uint required = 0;
            byte[] buf = new byte[4];
            if (!SetupDiGetDevicePropertyW(devInfoSet, ref devInfoData, ref key, out propType, buf, (uint)buf.Length, out required, 0)) {
                return false;
            }
            if (propType == DEVPROP_TYPE_BOOLEAN && required >= 1) {
                value = buf[0] != 0;
                return true;
            }
            return false;
        }

        public static bool TryGetDevicePropertyUInt32(IntPtr devInfoSet, ref SP_DEVINFO_DATA devInfoData, DEVPROPKEY key, out uint value) {
            value = 0;
            uint propType = 0;
            uint required = 0;
            byte[] buf = new byte[4];
            if (!SetupDiGetDevicePropertyW(devInfoSet, ref devInfoData, ref key, out propType, buf, (uint)buf.Length, out required, 0)) {
                return false;
            }
            if (propType == DEVPROP_TYPE_UINT32 && required >= 4) {
                value = BitConverter.ToUInt32(buf, 0);
                return true;
            }
            return false;
        }

        public static bool TryGetDevicePropertyGuid(IntPtr devInfoSet, ref SP_DEVINFO_DATA devInfoData, DEVPROPKEY key, out Guid value) {
            value = Guid.Empty;
            uint propType = 0;
            uint required = 0;
            byte[] buf = new byte[16];
            if (!SetupDiGetDevicePropertyW(devInfoSet, ref devInfoData, ref key, out propType, buf, (uint)buf.Length, out required, 0)) {
                return false;
            }
            if (propType == DEVPROP_TYPE_GUID && required == 16) {
                value = new Guid(buf);
                return true;
            }
            return false;
        }

        private static IntPtr AllocZeroedOverlapped(IntPtr hEvent) {
            int ovSize = Marshal.SizeOf(typeof(NATIVE_OVERLAPPED));
            IntPtr ovPtr = Marshal.AllocHGlobal(ovSize);
            for (int i = 0; i < ovSize; i++) {
                Marshal.WriteByte(ovPtr, i, 0);
            }
            NATIVE_OVERLAPPED ov = new NATIVE_OVERLAPPED();
            ov.EventHandle = hEvent;
            Marshal.StructureToPtr(ov, ovPtr, false);
            return ovPtr;
        }

        public static bool OverlappedWrite(IntPtr handle, byte[] data, int timeoutMs) {
            if (data == null || data.Length == 0) return false;
            IntPtr hEvent = CreateEventW(IntPtr.Zero, true, false, null);
            if (hEvent == IntPtr.Zero) return false;
            GCHandle pinned = new GCHandle();
            IntPtr ovPtr = IntPtr.Zero;
            bool ioPending = false;
            try {
                pinned = GCHandle.Alloc(data, GCHandleType.Pinned);
                ovPtr = AllocZeroedOverlapped(hEvent);
                uint written = 0;
                bool ok = WriteFile(handle, pinned.AddrOfPinnedObject(), (uint)data.Length, out written, ovPtr);
                if (!ok) {
                    int err = Marshal.GetLastWin32Error();
                    if (err != ERROR_IO_PENDING) return false;
                    ioPending = true;
                    uint wait = WaitForSingleObject(hEvent, (uint)Math.Max(0, timeoutMs));
                    if (wait != WAIT_OBJECT_0) {
                        CancelIoEx(handle, ovPtr);
                        uint dummy = 0;
                        GetOverlappedResult(handle, ovPtr, out dummy, true);
                        ioPending = false;
                        return false;
                    }
                    bool completed = GetOverlappedResult(handle, ovPtr, out written, true);
                    ioPending = false;
                    return completed && written > 0;
                }
                return written > 0;
            } finally {
                if (ioPending && ovPtr != IntPtr.Zero) {
                    try {
                        CancelIoEx(handle, ovPtr);
                        uint dummy = 0;
                        GetOverlappedResult(handle, ovPtr, out dummy, true);
                    } catch {
                        // Ignore cleanup error
                    }
                }
                if (ovPtr != IntPtr.Zero) {
                    Marshal.FreeHGlobal(ovPtr);
                }
                if (pinned.IsAllocated) {
                    pinned.Free();
                }
                CloseHandle(hEvent);
            }
        }

        public static int OverlappedRead(IntPtr handle, byte[] buffer, int timeoutMs) {
            if (buffer == null || buffer.Length == 0) return -1;
            IntPtr hEvent = CreateEventW(IntPtr.Zero, true, false, null);
            if (hEvent == IntPtr.Zero) return -1;
            GCHandle pinned = new GCHandle();
            IntPtr ovPtr = IntPtr.Zero;
            bool ioPending = false;
            try {
                pinned = GCHandle.Alloc(buffer, GCHandleType.Pinned);
                ovPtr = AllocZeroedOverlapped(hEvent);
                uint read = 0;
                bool ok = ReadFile(handle, pinned.AddrOfPinnedObject(), (uint)buffer.Length, out read, ovPtr);
                if (!ok) {
                    int err = Marshal.GetLastWin32Error();
                    if (err != ERROR_IO_PENDING) return -1;
                    ioPending = true;
                    uint wait = WaitForSingleObject(hEvent, (uint)Math.Max(0, timeoutMs));
                    if (wait != WAIT_OBJECT_0) {
                        CancelIoEx(handle, ovPtr);
                        uint dummy = 0;
                        GetOverlappedResult(handle, ovPtr, out dummy, true);
                        ioPending = false;
                        return -1;
                    }
                    bool completed = GetOverlappedResult(handle, ovPtr, out read, true);
                    ioPending = false;
                    if (!completed) return -1;
                    return (int)read;
                }
                return (int)read;
            } finally {
                if (ioPending && ovPtr != IntPtr.Zero) {
                    try {
                        CancelIoEx(handle, ovPtr);
                        uint dummy = 0;
                        GetOverlappedResult(handle, ovPtr, out dummy, true);
                    } catch {
                        // Ignore cleanup error
                    }
                }
                if (ovPtr != IntPtr.Zero) {
                    Marshal.FreeHGlobal(ovPtr);
                }
                if (pinned.IsAllocated) {
                    pinned.Free();
                }
                CloseHandle(hEvent);
            }
        }
    }

    internal static class DeviceClassifier {
        public static string CleanDeviceName(string raw) {
            if (string.IsNullOrEmpty(raw)) return string.Empty;
            string s = raw.Trim();
            string[] suffixes = new string[] {
                " Hands-Free AG Audio",
                " Hands-Free Audio",
                " Hands-Free",
                " Stereo",
                " Avrcp Transport",
                " AVRCP Transport"
            };
            for (int i = 0; i < suffixes.Length; i++) {
                if (s.EndsWith(suffixes[i], StringComparison.OrdinalIgnoreCase)) {
                    s = s.Substring(0, s.Length - suffixes[i].Length).Trim();
                }
            }
            return s;
        }

        public static bool IsGenericBluetoothName(string name) {
            if (string.IsNullOrEmpty(name)) return true;
            string l = name.ToLowerInvariant();
            if (l == "bluetooth device" || l == "bluetooth peripheral device" || l == "bluetooth le device") return true;
            if (l.StartsWith("microsoft bluetooth") || l.StartsWith("bluetooth ") && l.Contains("hands-free")) return true;
            if (l.Contains("hands-free ag") && l.Length < 25) return true;
            if (l.Contains("avrcp") || l.Contains("generic attribute") || l.Contains("battery service")) return true;
            if (l.Contains("hid-compliant") || l.Contains("hid-совместим")) return true;
            return false;
        }

        public static string InferTypeFromName(string name) {
            if (string.IsNullOrEmpty(name)) return "other";
            string l = name.ToLowerInvariant();

            if (l.Contains("mouse") || l.Contains("мышь") || l.Contains("superlight") || l.Contains("aerox") ||
                l.Contains("rival") || l.Contains("viper") || l.Contains("deathadder") || l.Contains("basilisk") ||
                l.Contains("orochi") || l.Contains("naga") || l.Contains("cobra") || l.Contains("pulsefire") ||
                l.Contains("mx master") || l.Contains("mx anywhere") || l.Contains("g305") || l.Contains("g502") ||
                l.Contains("g703") || l.Contains("g903") || l.Contains("g pro") || l.Contains("dark core") ||
                l.Contains("harpoon") || l.Contains("ironclaw") || l.Contains("katar") || l.Contains("sabre") ||
                l.Contains("m65") || l.Contains("m75") || l.Contains("prime wireless") || l.Contains("prime mini")) {
                return "mouse";
            }
            if (l.Contains("keyboard") || l.Contains("клавиатур") || l.Contains("keychron") || l.Contains("blackwidow") ||
                l.Contains("huntsman") || l.Contains("g915") || l.Contains("g715") || l.Contains("mx keys") ||
                l.Contains("mx mechanical") || l.Contains("apex") || l.Contains("k57") || l.Contains("k63") ||
                l.Contains("k70") || l.Contains("k100") || l.Contains("alloy")) {
                return "keyboard";
            }
            if (l.Contains("mic") || l.Contains("микрофон") || l.Contains("quadcast") || l.Contains("seiren") ||
                l.Contains("yeti") || l.Contains("rode") || l.Contains("wireless go") || l.Contains("dji mic") ||
                l.Contains("modmic") || l.Contains("solocast")) {
                return "microphone";
            }
            if (l.Contains("headset") || l.Contains("headphone") || l.Contains("наушник") || l.Contains("гарнитур") ||
                l.Contains("arctis") || l.Contains("nova ") || l.Contains("cloud") || l.Contains("blackshark") ||
                l.Contains("barracuda") || l.Contains("kraken") || l.Contains("virtuoso") || l.Contains("hs70") ||
                l.Contains("hs80") || l.Contains("void") || l.Contains("g733") || l.Contains("g435") ||
                l.Contains("g535") || l.Contains("g935") || l.Contains("pro x 2") || l.Contains("airpods") ||
                l.Contains("buds") || l.Contains("wh-1000") || l.Contains("wf-1000") || l.Contains("jbl") ||
                l.Contains("bose") || l.Contains("sennheiser") || l.Contains("beats") || l.Contains("sony")) {
                return "headset";
            }
            return "other";
        }

        public static string InferTypeFromBluetoothCod(uint cod) {
            if (cod == 0) return "other";
            uint major = (cod >> 8) & 0x1F;
            uint minor = (cod >> 2) & 0x3F;
            if (major == 0x05) {
                // Peripheral
                bool isKeyboard = (minor & 0x10) != 0;
                bool isMouse = (minor & 0x20) != 0;
                if (isMouse && !isKeyboard) return "mouse";
                if (isKeyboard && !isMouse) return "keyboard";
            } else if (major == 0x04) {
                // Audio / Video
                if (minor == 0x04) return "microphone";
                if (minor == 0x01 || minor == 0x02 || minor == 0x06 || minor == 0x05) return "headset";
            }
            return "other";
        }

        public static string NormalizeId(string raw) {
            if (string.IsNullOrEmpty(raw)) return "unknown";
            StringBuilder sb = new StringBuilder();
            string lower = raw.ToLowerInvariant();
            for (int i = 0; i < lower.Length; i++) {
                char c = lower[i];
                if ((c >= 'a' && c <= 'z') || (c >= '0' && c <= '9') || c == ':' || c == '-' || c == '_') {
                    sb.Append(c);
                }
            }
            return sb.ToString();
        }
    }

    internal class DiagPnpCandidate {
        public string Name;
        public string ClassName;
        public string Status;
        public int? BatteryPercent;
        public string ProviderMatched;
    }

    internal class DiagHidInterface {
        public ushort VendorId;
        public ushort ProductId;
        public ushort UsagePage;
        public ushort Usage;
        public int OutputReportLength;
        public int InputReportLength;
        public int FeatureReportLength;
        public string ProductName;
        public string ProviderMatched;
        public string SkipReason;
    }

    internal class BluetoothContainerInfo {
        public Guid ContainerId;
        public string BestName;
        public string BtAddress;
        public uint ClassOfDevice;
        public bool HasMouseClass;
        public bool HasKeyboardClass;
        public bool HasAudioClass;
        public bool IsConnectedKnown;
        public bool IsConnected;
    }

    internal class BluetoothPnpContext {
        public readonly object SyncRoot = new object();
        public Dictionary<Guid, BluetoothContainerInfo> Containers = new Dictionary<Guid, BluetoothContainerInfo>();
        public List<BatteryDeviceInfo> PnpBatteryDevices = new List<BatteryDeviceInfo>();
        public List<DiagPnpCandidate> DiagCandidates = new List<DiagPnpCandidate>();

        public BluetoothContainerInfo TryGetContainer(Guid containerId) {
            lock (SyncRoot) {
                BluetoothContainerInfo ci;
                if (Containers.TryGetValue(containerId, out ci)) {
                    return ci;
                }
                return null;
            }
        }

        public List<BatteryDeviceInfo> GetPnpBatteryDevicesSnapshot() {
            lock (SyncRoot) {
                return new List<BatteryDeviceInfo>(PnpBatteryDevices);
            }
        }

        public List<DiagPnpCandidate> GetDiagCandidatesSnapshot() {
            lock (SyncRoot) {
                return new List<DiagPnpCandidate>(DiagCandidates);
            }
        }

        public void Scan() {
            IntPtr devInfo = NativeWin32.SetupDiGetClassDevsW(IntPtr.Zero, null, IntPtr.Zero, NativeWin32.DIGCF_ALLCLASSES | NativeWin32.DIGCF_PRESENT);
            if (devInfo == IntPtr.Zero || devInfo == NativeWin32.INVALID_HANDLE_VALUE) return;

            Dictionary<Guid, BluetoothContainerInfo> localContainers = new Dictionary<Guid, BluetoothContainerInfo>();
            List<BatteryDeviceInfo> localDevices = new List<BatteryDeviceInfo>();
            List<PnpBatteryCandidate> candidates = new List<PnpBatteryCandidate>();

            try {
                uint idx = 0;
                while (true) {
                    NativeWin32.SP_DEVINFO_DATA data = new NativeWin32.SP_DEVINFO_DATA();
                    data.cbSize = (uint)Marshal.SizeOf(typeof(NativeWin32.SP_DEVINFO_DATA));
                    if (!NativeWin32.SetupDiEnumDeviceInfo(devInfo, idx, ref data)) break;
                    idx++;

                    string instanceId = NativeWin32.GetDevicePropertyString(devInfo, ref data, NativeWin32.DEVPKEY_Device_InstanceId) ?? string.Empty;
                    Guid containerId;
                    bool hasContainer = NativeWin32.TryGetDevicePropertyGuid(devInfo, ref data, NativeWin32.DEVPKEY_Device_ContainerId, out containerId) && containerId != Guid.Empty;

                    bool isBth = instanceId.StartsWith("BTH", StringComparison.OrdinalIgnoreCase);

                    if (hasContainer && (isBth || localContainers.ContainsKey(containerId))) {
                        BluetoothContainerInfo ci;
                        if (!localContainers.TryGetValue(containerId, out ci)) {
                            ci = new BluetoothContainerInfo();
                            ci.ContainerId = containerId;
                            localContainers[containerId] = ci;
                        }

                        string friendly = NativeWin32.GetDevicePropertyString(devInfo, ref data, NativeWin32.DEVPKEY_Device_FriendlyName);
                        string busDesc = NativeWin32.GetDevicePropertyString(devInfo, ref data, NativeWin32.DEVPKEY_Device_BusReportedDeviceDesc);
                        string devDesc = NativeWin32.GetDevicePropertyString(devInfo, ref data, NativeWin32.DEVPKEY_Device_DeviceDesc);

                        string[] nameCandidates = new string[] { friendly, busDesc, devDesc };
                        for (int n = 0; n < nameCandidates.Length; n++) {
                            string cleaned = DeviceClassifier.CleanDeviceName(nameCandidates[n]);
                            if (!string.IsNullOrEmpty(cleaned) && !DeviceClassifier.IsGenericBluetoothName(cleaned)) {
                                if (string.IsNullOrEmpty(ci.BestName) || cleaned.Length < ci.BestName.Length) {
                                    ci.BestName = cleaned;
                                }
                            }
                        }

                        string addr = NativeWin32.GetDevicePropertyString(devInfo, ref data, NativeWin32.DEVPKEY_Bluetooth_DeviceAddress);
                        if (!string.IsNullOrEmpty(addr) && string.IsNullOrEmpty(ci.BtAddress)) {
                            ci.BtAddress = addr.Replace(":", "").Replace("-", "").ToLowerInvariant();
                        }

                        uint cod;
                        if (NativeWin32.TryGetDevicePropertyUInt32(devInfo, ref data, NativeWin32.DEVPKEY_Bluetooth_ClassOfDevice, out cod) && cod != 0) {
                            ci.ClassOfDevice = cod;
                        }

                        bool connected;
                        if (NativeWin32.TryGetDevicePropertyBool(devInfo, ref data, NativeWin32.DEVPKEY_Device_IsConnected, out connected)) {
                            if (connected) {
                                ci.IsConnectedKnown = true;
                                ci.IsConnected = true;
                            } else if (!ci.IsConnectedKnown) {
                                ci.IsConnectedKnown = true;
                                ci.IsConnected = false;
                            }
                        }

                        Guid classGuid;
                        if (NativeWin32.TryGetDevicePropertyGuid(devInfo, ref data, NativeWin32.DEVPKEY_Device_ClassGuid, out classGuid)) {
                            if (classGuid == NativeWin32.CLASS_GUID_MOUSE) ci.HasMouseClass = true;
                            else if (classGuid == NativeWin32.CLASS_GUID_KEYBOARD) ci.HasKeyboardClass = true;
                            else if (classGuid == NativeWin32.CLASS_GUID_MEDIA || classGuid == NativeWin32.CLASS_GUID_AUDIOENDPOINT) ci.HasAudioClass = true;
                        }
                    }

                    byte battLevel;
                    if (NativeWin32.TryGetDevicePropertyByte(devInfo, ref data, NativeWin32.DEVPKEY_Bluetooth_Battery, out battLevel)) {
                        if (battLevel <= 100) {
                            bool nodeConnected;
                            bool hasNodeConnected = NativeWin32.TryGetDevicePropertyBool(devInfo, ref data, NativeWin32.DEVPKEY_Device_IsConnected, out nodeConnected);
                            if (hasNodeConnected && !nodeConnected) continue;

                            bool isCharging = false;
                            bool chg;
                            if (NativeWin32.TryGetDevicePropertyBool(devInfo, ref data, NativeWin32.DEVPKEY_Bluetooth_BatteryCharging, out chg)) {
                                isCharging = chg;
                            }

                            string nodeName = NativeWin32.GetDevicePropertyString(devInfo, ref data, NativeWin32.DEVPKEY_Device_FriendlyName);
                            if (string.IsNullOrEmpty(nodeName)) {
                                nodeName = NativeWin32.GetDevicePropertyString(devInfo, ref data, NativeWin32.DEVPKEY_Device_DeviceDesc);
                            }

                            PnpBatteryCandidate cand = new PnpBatteryCandidate();
                            cand.InstanceId = instanceId;
                            cand.ContainerId = hasContainer ? containerId : Guid.Empty;
                            cand.NodeName = DeviceClassifier.CleanDeviceName(nodeName);
                            cand.BatteryLevel = (int)battLevel;
                            cand.IsCharging = isCharging;
                            candidates.Add(cand);
                        }
                    }
                }
            } finally {
                NativeWin32.SetupDiDestroyDeviceInfoList(devInfo);
            }

            for (int i = 0; i < candidates.Count; i++) {
                PnpBatteryCandidate c = candidates[i];
                BluetoothContainerInfo ci = null;
                if (c.ContainerId != Guid.Empty) {
                    localContainers.TryGetValue(c.ContainerId, out ci);
                }

                if (ci != null && ci.IsConnectedKnown && !ci.IsConnected) {
                    continue;
                }

                string name = (ci != null && !string.IsNullOrEmpty(ci.BestName)) ? ci.BestName : c.NodeName;
                if (string.IsNullOrEmpty(name)) name = "Bluetooth Device";

                string idCore = (ci != null && !string.IsNullOrEmpty(ci.BtAddress))
                    ? ci.BtAddress
                    : (c.ContainerId != Guid.Empty ? c.ContainerId.ToString("N") : c.InstanceId.GetHashCode().ToString("x8"));

                string type = ResolveBluetoothType(ci, name);

                BatteryDeviceInfo d = new BatteryDeviceInfo();
                d.DeviceId = "bt:" + DeviceClassifier.NormalizeId(idCore);
                d.Name = name;
                d.Type = type;
                d.BatteryLevel = c.BatteryLevel;
                d.IsCharging = c.IsCharging;
                d.ConnectionType = "bluetooth";
                d.Provider = "bluetooth_pnp";
                d.Vendor = "Bluetooth";
                localDevices.Add(d);
            }

            lock (SyncRoot) {
                Containers = localContainers;
                PnpBatteryDevices = localDevices;
            }
        }

        public static string ResolveBluetoothType(BluetoothContainerInfo ci, string name) {
            string byName = DeviceClassifier.InferTypeFromName(name);
            if (byName != "other") return byName;
            if (ci != null) {
                string byCod = DeviceClassifier.InferTypeFromBluetoothCod(ci.ClassOfDevice);
                if (byCod != "other") return byCod;
                if (ci.HasMouseClass && !ci.HasKeyboardClass) return "mouse";
                if (ci.HasKeyboardClass && !ci.HasMouseClass) return "keyboard";
                if (ci.HasAudioClass) return "headset";
            }
            return "other";
        }

        private class PnpBatteryCandidate {
            public string InstanceId;
            public Guid ContainerId;
            public string NodeName;
            public int BatteryLevel;
            public bool IsCharging;
        }

        private class DiagRawPnpNode {
            public Guid ContainerId;
            public string NodeName;
            public string ClassName;
            public bool HasConnected;
            public bool IsConnected;
            public uint ProblemCode;
            public bool HasBattery;
            public int BatteryLevel;
        }

        private static bool IsWindowsBluetoothInfraNode(string name) {
            if (string.IsNullOrEmpty(name)) return true;
            string l = name.ToLowerInvariant();
            if (l.Contains("bluetooth enumerator") || l.Contains("bluetooth le enumerator")) return true;
            if (l.Contains("rfcomm protocol") || l.Contains("personal area network")) return true;
            if (l.Contains("generic access") || l.Contains("generic attribute")) return true;
            if (l.Contains("device information service") || l.Contains("service discovery")) return true;
            if (l == "microsoft bluetooth avrcp transport driver") return true;
            return false;
        }

        // Pure read-only SetupDi PnP/Bluetooth diagnostic scan (zero CreateFile calls, zero serials/MACs emitted)
        public void ScanDiagnostics() {
            List<DiagPnpCandidate> localDiagCandidates = new List<DiagPnpCandidate>();
            Dictionary<Guid, BluetoothContainerInfo> localContainers = new Dictionary<Guid, BluetoothContainerInfo>();

            List<DiagRawPnpNode> rawNodes = new List<DiagRawPnpNode>();
            HashSet<Guid> bleBatteryContainers = new HashSet<Guid>();

            IntPtr devInfo = NativeWin32.SetupDiGetClassDevsW(IntPtr.Zero, null, IntPtr.Zero, NativeWin32.DIGCF_ALLCLASSES | NativeWin32.DIGCF_PRESENT);
            if (devInfo != IntPtr.Zero && devInfo != NativeWin32.INVALID_HANDLE_VALUE) {
                try {
                    uint idx = 0;
                    while (true) {
                        NativeWin32.SP_DEVINFO_DATA data = new NativeWin32.SP_DEVINFO_DATA();
                        data.cbSize = (uint)Marshal.SizeOf(typeof(NativeWin32.SP_DEVINFO_DATA));
                        if (!NativeWin32.SetupDiEnumDeviceInfo(devInfo, idx, ref data)) break;
                        idx++;

                        string instanceId = NativeWin32.GetDevicePropertyString(devInfo, ref data, NativeWin32.DEVPKEY_Device_InstanceId) ?? string.Empty;
                        Guid containerId;
                        bool hasContainer = NativeWin32.TryGetDevicePropertyGuid(devInfo, ref data, NativeWin32.DEVPKEY_Device_ContainerId, out containerId) && containerId != Guid.Empty;
                        bool isBth = instanceId.StartsWith("BTH", StringComparison.OrdinalIgnoreCase);

                        string friendly = NativeWin32.GetDevicePropertyString(devInfo, ref data, NativeWin32.DEVPKEY_Device_FriendlyName);
                        string busDesc = NativeWin32.GetDevicePropertyString(devInfo, ref data, NativeWin32.DEVPKEY_Device_BusReportedDeviceDesc);
                        string devDesc = NativeWin32.GetDevicePropertyString(devInfo, ref data, NativeWin32.DEVPKEY_Device_DeviceDesc);

                        if (hasContainer && (isBth || localContainers.ContainsKey(containerId))) {
                            BluetoothContainerInfo ci;
                            if (!localContainers.TryGetValue(containerId, out ci)) {
                                ci = new BluetoothContainerInfo();
                                ci.ContainerId = containerId;
                                localContainers[containerId] = ci;
                            }

                            string[] nameCandidates = new string[] { friendly, busDesc, devDesc };
                            for (int n = 0; n < nameCandidates.Length; n++) {
                                string cleaned = DeviceClassifier.CleanDeviceName(nameCandidates[n]);
                                if (!string.IsNullOrEmpty(cleaned) && !DeviceClassifier.IsGenericBluetoothName(cleaned)) {
                                    if (string.IsNullOrEmpty(ci.BestName) || cleaned.Length < ci.BestName.Length) {
                                        ci.BestName = cleaned;
                                    }
                                }
                            }

                            bool connected;
                            if (NativeWin32.TryGetDevicePropertyBool(devInfo, ref data, NativeWin32.DEVPKEY_Device_IsConnected, out connected)) {
                                if (connected) {
                                    ci.IsConnectedKnown = true;
                                    ci.IsConnected = true;
                                } else if (!ci.IsConnectedKnown) {
                                    ci.IsConnectedKnown = true;
                                    ci.IsConnected = false;
                                }
                            }
                        }

                        byte battLevel;
                        bool hasBatt = NativeWin32.TryGetDevicePropertyByte(devInfo, ref data, NativeWin32.DEVPKEY_Bluetooth_Battery, out battLevel) && battLevel <= 100;

                        if (!hasBatt && !isBth) continue;

                        string rawName = !string.IsNullOrEmpty(friendly) ? friendly : (!string.IsNullOrEmpty(busDesc) ? busDesc : devDesc);
                        string cleanNodeName = DeviceClassifier.CleanDeviceName(rawName);
                        if (!hasBatt && IsWindowsBluetoothInfraNode(cleanNodeName)) continue;

                        string className = NativeWin32.GetDevicePropertyString(devInfo, ref data, NativeWin32.DEVPKEY_Device_Class);
                        if (string.IsNullOrEmpty(className)) className = "Unknown";

                        bool nodeConn;
                        bool hasNodeConn = NativeWin32.TryGetDevicePropertyBool(devInfo, ref data, NativeWin32.DEVPKEY_Device_IsConnected, out nodeConn);
                        uint probCode;
                        if (!NativeWin32.TryGetDevicePropertyUInt32(devInfo, ref data, NativeWin32.DEVPKEY_Device_ProblemCode, out probCode)) {
                            probCode = 0;
                        }

                        DiagRawPnpNode node = new DiagRawPnpNode();
                        node.ContainerId = hasContainer ? containerId : Guid.Empty;
                        node.NodeName = cleanNodeName;
                        node.ClassName = className;
                        node.HasConnected = hasNodeConn;
                        node.IsConnected = nodeConn;
                        node.ProblemCode = probCode;
                        node.HasBattery = hasBatt;
                        node.BatteryLevel = hasBatt ? (int)battLevel : 0;
                        rawNodes.Add(node);
                    }
                } finally {
                    NativeWin32.SetupDiDestroyDeviceInfoList(devInfo);
                }
            }

            // Enumerate BLE GATT Battery Service interfaces (pure SetupDi metadata, zero CreateFile calls)
            List<DiagPnpCandidate> bleServiceCandidates = new List<DiagPnpCandidate>();
            Guid serviceGuid = NativeWin32.GUID_BLE_BATTERY_SERVICE;
            IntPtr bleInfo = NativeWin32.SetupDiGetClassDevsW(ref serviceGuid, null, IntPtr.Zero, NativeWin32.DIGCF_PRESENT | NativeWin32.DIGCF_DEVICEINTERFACE);
            if (bleInfo != IntPtr.Zero && bleInfo != NativeWin32.INVALID_HANDLE_VALUE) {
                try {
                    uint idx = 0;
                    while (true) {
                        NativeWin32.SP_DEVICE_INTERFACE_DATA ifData = new NativeWin32.SP_DEVICE_INTERFACE_DATA();
                        ifData.cbSize = (uint)Marshal.SizeOf(typeof(NativeWin32.SP_DEVICE_INTERFACE_DATA));
                        if (!NativeWin32.SetupDiEnumDeviceInterfaces(bleInfo, IntPtr.Zero, ref serviceGuid, idx, ref ifData)) break;
                        idx++;

                        NativeWin32.SP_DEVINFO_DATA devData = new NativeWin32.SP_DEVINFO_DATA();
                        devData.cbSize = (uint)Marshal.SizeOf(typeof(NativeWin32.SP_DEVINFO_DATA));
                        uint required = 0;
                        NativeWin32.SetupDiGetDeviceInterfaceDetailW(bleInfo, ref ifData, IntPtr.Zero, 0, out required, ref devData);
                        if (required == 0 || required > 4096) continue;

                        IntPtr detailPtr = Marshal.AllocHGlobal((int)required);
                        bool gotDetail = false;
                        try {
                            Marshal.WriteInt32(detailPtr, IntPtr.Size == 8 ? 8 : 6);
                            gotDetail = NativeWin32.SetupDiGetDeviceInterfaceDetailW(bleInfo, ref ifData, detailPtr, required, out required, ref devData);
                        } finally {
                            Marshal.FreeHGlobal(detailPtr);
                        }
                        if (!gotDetail) continue;

                        Guid containerId;
                        bool hasContainer = NativeWin32.TryGetDevicePropertyGuid(bleInfo, ref devData, NativeWin32.DEVPKEY_Device_ContainerId, out containerId) && containerId != Guid.Empty;
                        BluetoothContainerInfo ci = null;
                        if (hasContainer) {
                            bleBatteryContainers.Add(containerId);
                            localContainers.TryGetValue(containerId, out ci);
                        }

                        bool nodeConn;
                        bool hasNodeConn = NativeWin32.TryGetDevicePropertyBool(bleInfo, ref devData, NativeWin32.DEVPKEY_Device_IsConnected, out nodeConn);
                        string status = "present";
                        if (hasNodeConn) {
                            status = nodeConn ? "connected" : "disconnected";
                        } else if (ci != null && ci.IsConnectedKnown) {
                            status = ci.IsConnected ? "connected" : "disconnected";
                        }

                        string name = (ci != null && !string.IsNullOrEmpty(ci.BestName)) ? ci.BestName : null;
                        if (string.IsNullOrEmpty(name)) {
                            name = DeviceClassifier.CleanDeviceName(NativeWin32.GetDevicePropertyString(bleInfo, ref devData, NativeWin32.DEVPKEY_Device_FriendlyName));
                        }
                        if (string.IsNullOrEmpty(name)) {
                            name = DeviceClassifier.CleanDeviceName(NativeWin32.GetDevicePropertyString(bleInfo, ref devData, NativeWin32.DEVPKEY_Device_DeviceDesc));
                        }
                        if (string.IsNullOrEmpty(name)) name = "Bluetooth LE Battery Service";

                        DiagPnpCandidate bleCand = new DiagPnpCandidate();
                        bleCand.Name = name;
                        bleCand.ClassName = "BLE_BatteryService";
                        bleCand.Status = status;
                        bleCand.BatteryPercent = null;
                        bleCand.ProviderMatched = (status != "disconnected") ? "ble_gatt" : string.Empty;
                        bleServiceCandidates.Add(bleCand);
                    }
                } finally {
                    NativeWin32.SetupDiDestroyDeviceInfoList(bleInfo);
                }
            }

            HashSet<string> seen = new HashSet<string>(StringComparer.OrdinalIgnoreCase);

            for (int i = 0; i < rawNodes.Count; i++) {
                DiagRawPnpNode n = rawNodes[i];
                BluetoothContainerInfo ci = null;
                if (n.ContainerId != Guid.Empty) {
                    localContainers.TryGetValue(n.ContainerId, out ci);
                }

                string name = (ci != null && !string.IsNullOrEmpty(ci.BestName)) ? ci.BestName : n.NodeName;
                if (string.IsNullOrEmpty(name)) {
                    if (!n.HasBattery) continue;
                    name = "Bluetooth Device";
                }

                string status = "present";
                if (n.HasConnected) {
                    status = n.IsConnected ? "connected" : "disconnected";
                } else if (ci != null && ci.IsConnectedKnown) {
                    status = ci.IsConnected ? "connected" : "disconnected";
                } else if (n.ProblemCode != 0) {
                    status = "problem_" + n.ProblemCode.ToString(CultureInfo.InvariantCulture);
                }

                string providerMatched = string.Empty;
                if (n.HasBattery && status != "disconnected") {
                    providerMatched = "bluetooth_pnp";
                } else if (n.ContainerId != Guid.Empty && bleBatteryContainers.Contains(n.ContainerId) && status != "disconnected") {
                    providerMatched = "ble_gatt";
                }

                int? battPct = n.HasBattery ? (int?)n.BatteryLevel : null;
                string dedupKey = string.Format(
                    CultureInfo.InvariantCulture,
                    "{0}|{1}|{2}|{3}|{4}",
                    name,
                    n.ClassName,
                    status,
                    battPct.HasValue ? battPct.Value.ToString(CultureInfo.InvariantCulture) : "null",
                    providerMatched);
                if (!seen.Add(dedupKey)) continue;

                DiagPnpCandidate cand = new DiagPnpCandidate();
                cand.Name = name;
                cand.ClassName = n.ClassName;
                cand.Status = status;
                cand.BatteryPercent = battPct;
                cand.ProviderMatched = providerMatched;
                localDiagCandidates.Add(cand);
            }

            for (int i = 0; i < bleServiceCandidates.Count; i++) {
                DiagPnpCandidate b = bleServiceCandidates[i];
                string dedupKey = string.Format(
                    CultureInfo.InvariantCulture,
                    "{0}|{1}|{2}|null|{3}",
                    b.Name,
                    b.ClassName,
                    b.Status,
                    b.ProviderMatched);
                if (!seen.Add(dedupKey)) continue;
                localDiagCandidates.Add(b);
            }

            lock (SyncRoot) {
                Containers = localContainers;
                DiagCandidates = localDiagCandidates;
            }
        }
    }

    internal class BluetoothPnpProvider : IBatteryProvider {
        private readonly BluetoothPnpContext _ctx;
        public BluetoothPnpProvider(BluetoothPnpContext ctx) { _ctx = ctx; }
        public string Name { get { return "bluetooth_pnp"; } }
        public int TimeoutMs { get { return 2000; } }

        public List<BatteryDeviceInfo> Query() {
            _ctx.Scan();
            return _ctx.GetPnpBatteryDevicesSnapshot();
        }
    }

    internal class BleGattBatteryProvider : IBatteryProvider {
        private readonly BluetoothPnpContext _ctx;
        public BleGattBatteryProvider(BluetoothPnpContext ctx) { _ctx = ctx; }
        public string Name { get { return "ble_gatt"; } }
        public int TimeoutMs { get { return 2000; } }

        public List<BatteryDeviceInfo> Query() {
            List<BatteryDeviceInfo> results = new List<BatteryDeviceInfo>();
            Guid serviceGuid = NativeWin32.GUID_BLE_BATTERY_SERVICE;
            IntPtr devInfo = NativeWin32.SetupDiGetClassDevsW(ref serviceGuid, null, IntPtr.Zero, NativeWin32.DIGCF_PRESENT | NativeWin32.DIGCF_DEVICEINTERFACE);
            if (devInfo == IntPtr.Zero || devInfo == NativeWin32.INVALID_HANDLE_VALUE) return results;

            try {
                uint idx = 0;
                while (true) {
                    NativeWin32.SP_DEVICE_INTERFACE_DATA ifData = new NativeWin32.SP_DEVICE_INTERFACE_DATA();
                    ifData.cbSize = (uint)Marshal.SizeOf(typeof(NativeWin32.SP_DEVICE_INTERFACE_DATA));
                    if (!NativeWin32.SetupDiEnumDeviceInterfaces(devInfo, IntPtr.Zero, ref serviceGuid, idx, ref ifData)) break;
                    idx++;

                    NativeWin32.SP_DEVINFO_DATA devData = new NativeWin32.SP_DEVINFO_DATA();
                    devData.cbSize = (uint)Marshal.SizeOf(typeof(NativeWin32.SP_DEVINFO_DATA));

                    uint required = 0;
                    NativeWin32.SetupDiGetDeviceInterfaceDetailW(devInfo, ref ifData, IntPtr.Zero, 0, out required, ref devData);
                    if (required == 0 || required > 4096) continue;

                    IntPtr detailPtr = Marshal.AllocHGlobal((int)required);
                    string devicePath = null;
                    try {
                        Marshal.WriteInt32(detailPtr, IntPtr.Size == 8 ? 8 : 6);
                        if (NativeWin32.SetupDiGetDeviceInterfaceDetailW(devInfo, ref ifData, detailPtr, required, out required, ref devData)) {
                            devicePath = Marshal.PtrToStringUni(new IntPtr(detailPtr.ToInt64() + 4));
                        }
                    } finally {
                        Marshal.FreeHGlobal(detailPtr);
                    }

                    if (string.IsNullOrEmpty(devicePath)) continue;

                    bool nodeConnected;
                    if (NativeWin32.TryGetDevicePropertyBool(devInfo, ref devData, NativeWin32.DEVPKEY_Device_IsConnected, out nodeConnected) && !nodeConnected) {
                        continue;
                    }

                    Guid containerId;
                    bool hasContainer = NativeWin32.TryGetDevicePropertyGuid(devInfo, ref devData, NativeWin32.DEVPKEY_Device_ContainerId, out containerId) && containerId != Guid.Empty;
                    BluetoothContainerInfo ci = null;
                    if (hasContainer) {
                        ci = _ctx.TryGetContainer(containerId);
                        if (ci != null && ci.IsConnectedKnown && !ci.IsConnected) continue;
                    }

                    int level = ReadBleBatteryLevel(devicePath);
                    if (level < 0 || level > 100) continue;

                    string name = (ci != null && !string.IsNullOrEmpty(ci.BestName)) ? ci.BestName : null;
                    if (string.IsNullOrEmpty(name)) {
                        name = DeviceClassifier.CleanDeviceName(NativeWin32.GetDevicePropertyString(devInfo, ref devData, NativeWin32.DEVPKEY_Device_FriendlyName));
                    }
                    if (string.IsNullOrEmpty(name) || DeviceClassifier.IsGenericBluetoothName(name)) {
                        name = "Bluetooth LE Device";
                    }

                    string idCore = (ci != null && !string.IsNullOrEmpty(ci.BtAddress))
                        ? ci.BtAddress
                        : (hasContainer ? containerId.ToString("N") : devicePath.GetHashCode().ToString("x8"));

                    BatteryDeviceInfo d = new BatteryDeviceInfo();
                    d.DeviceId = "bt:" + DeviceClassifier.NormalizeId(idCore);
                    d.Name = name;
                    d.Type = BluetoothPnpContext.ResolveBluetoothType(ci, name);
                    d.BatteryLevel = level;
                    d.IsCharging = false;
                    d.ConnectionType = "bluetooth";
                    d.Provider = "ble_gatt";
                    d.Vendor = "Bluetooth LE";
                    results.Add(d);
                }
            } finally {
                NativeWin32.SetupDiDestroyDeviceInfoList(devInfo);
            }

            return results;
        }

        private static int ReadBleBatteryLevel(string devicePath) {
            IntPtr hService = NativeWin32.CreateFileW(
                devicePath,
                NativeWin32.GENERIC_READ,
                NativeWin32.FILE_SHARE_READ | NativeWin32.FILE_SHARE_WRITE,
                IntPtr.Zero,
                NativeWin32.OPEN_EXISTING,
                0,
                IntPtr.Zero);
            if (hService == IntPtr.Zero || hService == NativeWin32.INVALID_HANDLE_VALUE) return -1;

            try {
                ushort charCount = 0;
                NativeWin32.BluetoothGATTGetCharacteristics(hService, IntPtr.Zero, 0, null, out charCount, NativeWin32.BLUETOOTH_GATT_FLAG_NONE);
                if (charCount == 0 || charCount > 64) return -1;

                NativeWin32.BTH_LE_GATT_CHARACTERISTIC[] chars = new NativeWin32.BTH_LE_GATT_CHARACTERISTIC[charCount];
                ushort actual = 0;
                int hr = NativeWin32.BluetoothGATTGetCharacteristics(hService, IntPtr.Zero, charCount, chars, out actual, NativeWin32.BLUETOOTH_GATT_FLAG_NONE);
                if (hr != 0) return -1;

                for (int i = 0; i < actual; i++) {
                    if (chars[i].CharacteristicUuid.IsShortUuid && chars[i].CharacteristicUuid.Value.ShortUuid == 0x2A19) {
                        NativeWin32.BTH_LE_GATT_CHARACTERISTIC battChar = chars[i];
                        int val = ReadCharacteristicByte(hService, ref battChar, NativeWin32.BLUETOOTH_GATT_FLAG_FORCE_READ_FROM_CACHE);
                        if (val < 0) {
                            val = ReadCharacteristicByte(hService, ref battChar, NativeWin32.BLUETOOTH_GATT_FLAG_NONE);
                        }
                        return val;
                    }
                }
                return -1;
            } catch {
                return -1;
            } finally {
                NativeWin32.CloseHandle(hService);
            }
        }

        private static int ReadCharacteristicByte(IntPtr hService, ref NativeWin32.BTH_LE_GATT_CHARACTERISTIC battChar, uint flags) {
            ushort reqSize = 0;
            NativeWin32.BluetoothGATTGetCharacteristicValue(hService, ref battChar, 0, IntPtr.Zero, out reqSize, flags);
            if (reqSize < 5 || reqSize > 128) return -1;
            IntPtr valPtr = Marshal.AllocHGlobal((int)reqSize);
            try {
                ushort actualSize = 0;
                int hr = NativeWin32.BluetoothGATTGetCharacteristicValue(hService, ref battChar, reqSize, valPtr, out actualSize, flags);
                if (hr != 0) return -1;
                uint dataSize = (uint)Marshal.ReadInt32(valPtr, 0);
                if (dataSize >= 1 && reqSize >= 5) {
                    return Marshal.ReadByte(valPtr, 4);
                }
                return -1;
            } finally {
                Marshal.FreeHGlobal(valPtr);
            }
        }
    }

    internal class HidDeviceEntry {
        public string Path;
        public ushort VendorId;
        public ushort ProductId;
        public ushort VersionNumber;
        public ushort UsagePage;
        public ushort Usage;
        public ushort InputReportLength;
        public ushort OutputReportLength;
        public ushort FeatureReportLength;
        public string ProductName;
        public string Manufacturer;
        public string SerialNumber;
    }

    internal class HidInventory {
        public readonly object SyncRoot = new object();
        public List<HidDeviceEntry> Devices = new List<HidDeviceEntry>();
        public List<DiagHidInterface> DiagInterfaces = new List<DiagHidInterface>();
        public int DiagSkippedStandardInputCount = 0;

        public List<HidDeviceEntry> GetDevicesSnapshot() {
            lock (SyncRoot) {
                return new List<HidDeviceEntry>(Devices);
            }
        }

        public List<DiagHidInterface> GetDiagInterfacesSnapshot(out int skippedCount) {
            lock (SyncRoot) {
                skippedCount = DiagSkippedStandardInputCount;
                return new List<DiagHidInterface>(DiagInterfaces);
            }
        }

        private static bool ContainsStandardInputHidId(string[] ids) {
            if (ids == null) return false;
            for (int i = 0; i < ids.Length; i++) {
                string s = ids[i];
                if (string.IsNullOrEmpty(s)) continue;
                if (s.IndexOf("HID_DEVICE_SYSTEM_MOUSE", StringComparison.OrdinalIgnoreCase) >= 0 ||
                    s.IndexOf("HID_DEVICE_SYSTEM_KEYBOARD", StringComparison.OrdinalIgnoreCase) >= 0 ||
                    s.IndexOf("HID_DEVICE_UP:0001_U:0002", StringComparison.OrdinalIgnoreCase) >= 0 ||
                    s.IndexOf("HID_DEVICE_UP:0001_U:0006", StringComparison.OrdinalIgnoreCase) >= 0) {
                    return true;
                }
            }
            return false;
        }

        private static bool IsStandardInputPnpDevice(IntPtr devInfo, ref NativeWin32.SP_DEVINFO_DATA devData) {
            Guid classGuid;
            if (NativeWin32.TryGetDevicePropertyGuid(devInfo, ref devData, NativeWin32.DEVPKEY_Device_ClassGuid, out classGuid)) {
                if (classGuid == NativeWin32.CLASS_GUID_MOUSE || classGuid == NativeWin32.CLASS_GUID_KEYBOARD) {
                    return true;
                }
            }

            string[] hwIds = NativeWin32.GetDevicePropertyStringList(devInfo, ref devData, NativeWin32.DEVPKEY_Device_HardwareIds);
            if (ContainsStandardInputHidId(hwIds)) return true;

            string[] compatIds = NativeWin32.GetDevicePropertyStringList(devInfo, ref devData, NativeWin32.DEVPKEY_Device_CompatibleIds);
            if (ContainsStandardInputHidId(compatIds)) return true;

            return false;
        }

        private static bool HasHidBatteryFeatureUsage(IntPtr preparsed, NativeWin32.HIDP_CAPS caps) {
            if (caps.NumberFeatureValueCaps == 0 || caps.FeatureReportByteLength == 0) return false;
            ushort len = caps.NumberFeatureValueCaps;
            NativeWin32.HIDP_VALUE_CAPS[] vcaps = new NativeWin32.HIDP_VALUE_CAPS[len];
            // ReportType 2 = HidP_Feature (pure in-memory descriptor inspection, zero device I/O)
            if (NativeWin32.HidP_GetValueCaps(2, vcaps, ref len, preparsed) != NativeWin32.HIDP_STATUS_SUCCESS) {
                return false;
            }
            for (int c = 0; c < len; c++) {
                NativeWin32.HIDP_VALUE_CAPS vc = vcaps[c];
                if ((vc.UsagePage == 0x0085 && (vc.UsageMin == 0x0065 || vc.UsageMin == 0x0066)) ||
                    (vc.UsagePage == 0x0006 && vc.UsageMin == 0x0020)) {
                    return true;
                }
            }
            return false;
        }

        private static void ClassifyDiagHidInterface(
            ushort vid,
            ushort pid,
            ushort usagePage,
            ushort usage,
            ushort outLen,
            ushort inLen,
            ushort featLen,
            string productName,
            string devPath,
            bool hasHidBatteryFeatureUsage,
            out string providerMatched,
            out string skipReason) {

            providerMatched = string.Empty;
            skipReason = string.Empty;

            if (usagePage == 0x0001 && (usage == 0x0002 || usage == 0x0006)) {
                skipReason = "standard_input_blocked";
                return;
            }

            string vendorSkipReason = string.Empty;
            if (vid == LogitechHidppProvider.VID_LOGITECH) {
                if (usagePage != 0xFF00) {
                    vendorSkipReason = "usage_page_mismatch";
                } else if (outLen < 20 || inLen < 20) {
                    vendorSkipReason = "report_length_mismatch";
                } else {
                    providerMatched = "Logitech";
                    return;
                }
            } else if (vid == SteelSeriesHidProvider.VID_STEELSERIES) {
                if (!SteelSeriesHidProvider.IsKnownProductId(pid)) {
                    vendorSkipReason = "pid_not_whitelisted";
                } else if ((usagePage == 0x0001 && usage == 0x0080) || usagePage == 0x000C) {
                    vendorSkipReason = "system_or_consumer_control";
                } else if (usagePage < 0xFF00 && !SteelSeriesHidProvider.IsMi03Interface(devPath)) {
                    vendorSkipReason = "usage_page_mismatch";
                } else if (outLen < 2 || inLen < 3) {
                    vendorSkipReason = "report_length_mismatch";
                } else {
                    providerMatched = "SteelSeries";
                    return;
                }
            } else if (vid == HyperXHidProvider.VID_KINGSTON || vid == HyperXHidProvider.VID_HP_HYPERX) {
                if (!HyperXHidProvider.IsKnownProductId(vid, pid)) {
                    vendorSkipReason = "pid_not_whitelisted";
                } else if (usagePage < 0xFF00) {
                    vendorSkipReason = "usage_page_mismatch";
                } else if (outLen == 0 || inLen == 0) {
                    vendorSkipReason = "report_length_mismatch";
                } else {
                    providerMatched = "HyperX";
                    return;
                }
            } else if (vid == CorsairHidProvider.VID_CORSAIR) {
                if (!CorsairHidProvider.IsKnownProductId(pid)) {
                    vendorSkipReason = "pid_not_whitelisted";
                } else if (usagePage != 0xFF42 && usagePage != 0xFF00) {
                    vendorSkipReason = "usage_page_mismatch";
                } else if (outLen < 32 || inLen < 32) {
                    vendorSkipReason = "report_length_mismatch";
                } else {
                    providerMatched = "Corsair";
                    return;
                }
            } else if (vid == RazerHidProvider.VID_RAZER) {
                if (!RazerHidProvider.IsKnownProductId(pid)) {
                    vendorSkipReason = "pid_not_whitelisted";
                } else if (usagePage < 0xFF00) {
                    vendorSkipReason = "usage_page_mismatch";
                } else if (featLen < 91) {
                    vendorSkipReason = "report_length_mismatch";
                } else {
                    providerMatched = "Razer";
                    return;
                }
            }

            string prodLower = (productName ?? string.Empty).ToLowerInvariant();
            bool isUps = (usagePage == 0x0084) ||
                prodLower.Contains("ups") ||
                prodLower.Contains("apc ") ||
                prodLower.Contains("cyberpower") ||
                prodLower.Contains("eaton");
            if (isUps) {
                skipReason = "ups_power_device";
                return;
            }

            if (hasHidBatteryFeatureUsage) {
                providerMatched = "hid_battery";
                return;
            }

            if (!string.IsNullOrEmpty(vendorSkipReason)) {
                skipReason = vendorSkipReason;
                return;
            }

            if ((usagePage == 0x0001 && usage == 0x0080) || usagePage == 0x000C) {
                skipReason = "system_or_consumer_control";
                return;
            }

            skipReason = "unsupported_vendor_or_no_battery_usage";
        }

        public void Scan() {
            Guid hidGuid;
            NativeWin32.HidD_GetHidGuid(out hidGuid);

            IntPtr devInfo = NativeWin32.SetupDiGetClassDevsW(ref hidGuid, null, IntPtr.Zero, NativeWin32.DIGCF_PRESENT | NativeWin32.DIGCF_DEVICEINTERFACE);
            if (devInfo == IntPtr.Zero || devInfo == NativeWin32.INVALID_HANDLE_VALUE) return;

            try {
                uint idx = 0;
                while (true) {
                    NativeWin32.SP_DEVICE_INTERFACE_DATA ifData = new NativeWin32.SP_DEVICE_INTERFACE_DATA();
                    ifData.cbSize = (uint)Marshal.SizeOf(typeof(NativeWin32.SP_DEVICE_INTERFACE_DATA));
                    if (!NativeWin32.SetupDiEnumDeviceInterfaces(devInfo, IntPtr.Zero, ref hidGuid, idx, ref ifData)) break;
                    idx++;

                    NativeWin32.SP_DEVINFO_DATA devData = new NativeWin32.SP_DEVINFO_DATA();
                    devData.cbSize = (uint)Marshal.SizeOf(typeof(NativeWin32.SP_DEVINFO_DATA));

                    uint required = 0;
                    NativeWin32.SetupDiGetDeviceInterfaceDetailW(devInfo, ref ifData, IntPtr.Zero, 0, out required, ref devData);
                    if (required == 0 || required > 4096) continue;

                    IntPtr detailPtr = Marshal.AllocHGlobal((int)required);
                    string devPath = null;
                    try {
                        Marshal.WriteInt32(detailPtr, IntPtr.Size == 8 ? 8 : 6);
                        if (NativeWin32.SetupDiGetDeviceInterfaceDetailW(devInfo, ref ifData, detailPtr, required, out required, ref devData)) {
                            devPath = Marshal.PtrToStringUni(new IntPtr(detailPtr.ToInt64() + 4));
                        }
                    } finally {
                        Marshal.FreeHGlobal(detailPtr);
                    }

                    if (string.IsNullOrEmpty(devPath)) continue;

                    // Strictly skip standard mouse/keyboard input collections via PnP metadata before any CreateFile call
                    if (IsStandardInputPnpDevice(devInfo, ref devData)) continue;

                    // Open with desiredAccess = 0 (metadata-only, safe for EAC/AV)
                    IntPtr h = NativeWin32.CreateFileW(
                        devPath,
                        0,
                        NativeWin32.FILE_SHARE_READ | NativeWin32.FILE_SHARE_WRITE,
                        IntPtr.Zero,
                        NativeWin32.OPEN_EXISTING,
                        0,
                        IntPtr.Zero);
                    if (h == IntPtr.Zero || h == NativeWin32.INVALID_HANDLE_VALUE) continue;

                    try {
                        NativeWin32.HIDD_ATTRIBUTES attrs = new NativeWin32.HIDD_ATTRIBUTES();
                        attrs.Size = Marshal.SizeOf(typeof(NativeWin32.HIDD_ATTRIBUTES));
                        if (!NativeWin32.HidD_GetAttributes(h, ref attrs)) continue;

                        IntPtr preparsed;
                        if (!NativeWin32.HidD_GetPreparsedData(h, out preparsed)) continue;
                        NativeWin32.HIDP_CAPS caps;
                        bool gotCaps = false;
                        try {
                            gotCaps = (NativeWin32.HidP_GetCaps(preparsed, out caps) == NativeWin32.HIDP_STATUS_SUCCESS);
                        } finally {
                            NativeWin32.HidD_FreePreparsedData(preparsed);
                        }
                        if (!gotCaps) continue;

                        // Belt-and-suspenders guard: never retain standard mouse (0x01:0x02) or keyboard (0x01:0x06)
                        if (caps.UsagePage == 0x0001 && (caps.Usage == 0x0002 || caps.Usage == 0x0006)) continue;

                        HidDeviceEntry entry = new HidDeviceEntry();
                        entry.Path = devPath;
                        entry.VendorId = attrs.VendorID;
                        entry.ProductId = attrs.ProductID;
                        entry.VersionNumber = attrs.VersionNumber;
                        entry.UsagePage = caps.UsagePage;
                        entry.Usage = caps.Usage;
                        entry.InputReportLength = caps.InputReportByteLength;
                        entry.OutputReportLength = caps.OutputReportByteLength;
                        entry.FeatureReportLength = caps.FeatureReportByteLength;
                        entry.ProductName = ReadHidString(h, 0);
                        entry.Manufacturer = ReadHidString(h, 1);
                        entry.SerialNumber = ReadHidString(h, 2);
                        lock (SyncRoot) {
                            Devices.Add(entry);
                        }
                    } finally {
                        NativeWin32.CloseHandle(h);
                    }
                }
            } finally {
                NativeWin32.SetupDiDestroyDeviceInfoList(devInfo);
            }
        }

        // Pure read-only HID metadata diagnostic scan:
        // - Skips standard mouse (0x0001:0x0002) and keyboard (0x0001:0x0006) via SetupDi before CreateFileW
        // - Never opens with GENERIC_READ/GENERIC_WRITE; never calls ReadFile/WriteFile/GetFeature/SetOutputReport
        // - Never reads or emits serial numbers or device paths
        public void ScanDiagnostics() {
            List<DiagHidInterface> localDiagInterfaces = new List<DiagHidInterface>();
            int localSkippedCount = 0;

            Guid hidGuid;
            NativeWin32.HidD_GetHidGuid(out hidGuid);

            IntPtr devInfo = NativeWin32.SetupDiGetClassDevsW(ref hidGuid, null, IntPtr.Zero, NativeWin32.DIGCF_PRESENT | NativeWin32.DIGCF_DEVICEINTERFACE);
            if (devInfo == IntPtr.Zero || devInfo == NativeWin32.INVALID_HANDLE_VALUE) {
                lock (SyncRoot) {
                    DiagInterfaces = localDiagInterfaces;
                    DiagSkippedStandardInputCount = localSkippedCount;
                }
                return;
            }

            HashSet<string> seenPaths = new HashSet<string>(StringComparer.OrdinalIgnoreCase);

            try {
                uint idx = 0;
                while (true) {
                    NativeWin32.SP_DEVICE_INTERFACE_DATA ifData = new NativeWin32.SP_DEVICE_INTERFACE_DATA();
                    ifData.cbSize = (uint)Marshal.SizeOf(typeof(NativeWin32.SP_DEVICE_INTERFACE_DATA));
                    if (!NativeWin32.SetupDiEnumDeviceInterfaces(devInfo, IntPtr.Zero, ref hidGuid, idx, ref ifData)) break;
                    idx++;

                    NativeWin32.SP_DEVINFO_DATA devData = new NativeWin32.SP_DEVINFO_DATA();
                    devData.cbSize = (uint)Marshal.SizeOf(typeof(NativeWin32.SP_DEVINFO_DATA));

                    uint required = 0;
                    NativeWin32.SetupDiGetDeviceInterfaceDetailW(devInfo, ref ifData, IntPtr.Zero, 0, out required, ref devData);
                    if (required == 0 || required > 4096) continue;

                    IntPtr detailPtr = Marshal.AllocHGlobal((int)required);
                    string devPath = null;
                    try {
                        Marshal.WriteInt32(detailPtr, IntPtr.Size == 8 ? 8 : 6);
                        if (NativeWin32.SetupDiGetDeviceInterfaceDetailW(devInfo, ref ifData, detailPtr, required, out required, ref devData)) {
                            devPath = Marshal.PtrToStringUni(new IntPtr(detailPtr.ToInt64() + 4));
                        }
                    } finally {
                        Marshal.FreeHGlobal(detailPtr);
                    }

                    if (string.IsNullOrEmpty(devPath)) continue;
                    if (!seenPaths.Add(devPath)) continue;

                    // Pre-filter standard mouse/keyboard input collections via SetupDi without calling CreateFileW
                    if (IsStandardInputPnpDevice(devInfo, ref devData)) {
                        localSkippedCount++;
                        continue;
                    }

                    // Metadata-only handle (desiredAccess = 0); zero read/write I/O
                    IntPtr h = NativeWin32.CreateFileW(
                        devPath,
                        0,
                        NativeWin32.FILE_SHARE_READ | NativeWin32.FILE_SHARE_WRITE,
                        IntPtr.Zero,
                        NativeWin32.OPEN_EXISTING,
                        0,
                        IntPtr.Zero);
                    if (h == IntPtr.Zero || h == NativeWin32.INVALID_HANDLE_VALUE) continue;

                    try {
                        NativeWin32.HIDD_ATTRIBUTES attrs = new NativeWin32.HIDD_ATTRIBUTES();
                        attrs.Size = Marshal.SizeOf(typeof(NativeWin32.HIDD_ATTRIBUTES));
                        if (!NativeWin32.HidD_GetAttributes(h, ref attrs)) continue;

                        IntPtr preparsed;
                        if (!NativeWin32.HidD_GetPreparsedData(h, out preparsed)) continue;
                        NativeWin32.HIDP_CAPS caps;
                        bool gotCaps = false;
                        bool hasHidBatteryUsage = false;
                        try {
                            gotCaps = (NativeWin32.HidP_GetCaps(preparsed, out caps) == NativeWin32.HIDP_STATUS_SUCCESS);
                            if (gotCaps && !(caps.UsagePage == 0x0001 && (caps.Usage == 0x0002 || caps.Usage == 0x0006))) {
                                hasHidBatteryUsage = HasHidBatteryFeatureUsage(preparsed, caps);
                            }
                        } finally {
                            NativeWin32.HidD_FreePreparsedData(preparsed);
                        }
                        if (!gotCaps) continue;

                        if (caps.UsagePage == 0x0001 && (caps.Usage == 0x0002 || caps.Usage == 0x0006)) {
                            localSkippedCount++;
                            continue;
                        }

                        string productName = ReadHidString(h, 0);
                        string providerMatched;
                        string skipReason;
                        ClassifyDiagHidInterface(
                            attrs.VendorID,
                            attrs.ProductID,
                            caps.UsagePage,
                            caps.Usage,
                            caps.OutputReportByteLength,
                            caps.InputReportByteLength,
                            caps.FeatureReportByteLength,
                            productName,
                            devPath,
                            hasHidBatteryUsage,
                            out providerMatched,
                            out skipReason);

                        DiagHidInterface diagItem = new DiagHidInterface();
                        diagItem.VendorId = attrs.VendorID;
                        diagItem.ProductId = attrs.ProductID;
                        diagItem.UsagePage = caps.UsagePage;
                        diagItem.Usage = caps.Usage;
                        diagItem.OutputReportLength = caps.OutputReportByteLength;
                        diagItem.InputReportLength = caps.InputReportByteLength;
                        diagItem.FeatureReportLength = caps.FeatureReportByteLength;
                        diagItem.ProductName = productName;
                        diagItem.ProviderMatched = providerMatched;
                        diagItem.SkipReason = skipReason;
                        localDiagInterfaces.Add(diagItem);
                    } finally {
                        NativeWin32.CloseHandle(h);
                    }
                }
            } finally {
                NativeWin32.SetupDiDestroyDeviceInfoList(devInfo);
            }

            lock (SyncRoot) {
                DiagInterfaces = localDiagInterfaces;
                DiagSkippedStandardInputCount = localSkippedCount;
            }
        }

        private static string ReadHidString(IntPtr h, int kind) {
            byte[] buf = new byte[256];
            bool ok = false;
            if (kind == 0) ok = NativeWin32.HidD_GetProductString(h, buf, (uint)buf.Length);
            else if (kind == 1) ok = NativeWin32.HidD_GetManufacturerString(h, buf, (uint)buf.Length);
            else ok = NativeWin32.HidD_GetSerialNumberString(h, buf, (uint)buf.Length);
            if (!ok) return string.Empty;
            string s = Encoding.Unicode.GetString(buf);
            int nullIdx = s.IndexOf('\0');
            if (nullIdx >= 0) s = s.Substring(0, nullIdx);
            return s.Trim();
        }
    }

    internal class HidBatteryUsageProvider : IBatteryProvider {
        private readonly HidInventory _inv;
        public HidBatteryUsageProvider(HidInventory inv) { _inv = inv; }
        public string Name { get { return "hid_battery"; } }
        public int TimeoutMs { get { return 1500; } }

        public List<BatteryDeviceInfo> Query() {
            List<BatteryDeviceInfo> results = new List<BatteryDeviceInfo>();
            List<HidDeviceEntry> devices = _inv.GetDevicesSnapshot();
            for (int i = 0; i < devices.Count; i++) {
                HidDeviceEntry dev = devices[i];
                // Never touch standard mouse/keyboard input collections
                if (dev.UsagePage == 0x0001 && (dev.Usage == 0x0002 || dev.Usage == 0x0006)) continue;
                // Skip UPS power devices
                if (dev.UsagePage == 0x0084) continue;
                string prodLower = (dev.ProductName ?? string.Empty).ToLowerInvariant();
                if (prodLower.Contains("ups") || prodLower.Contains("apc ") || prodLower.Contains("cyberpower") || prodLower.Contains("eaton")) continue;

                if (dev.FeatureReportLength == 0 && dev.UsagePage != 0x0085 && dev.UsagePage != 0x0006) continue;

                IntPtr h = NativeWin32.CreateFileW(
                    dev.Path,
                    0,
                    NativeWin32.FILE_SHARE_READ | NativeWin32.FILE_SHARE_WRITE,
                    IntPtr.Zero,
                    NativeWin32.OPEN_EXISTING,
                    0,
                    IntPtr.Zero);
                if (h == IntPtr.Zero || h == NativeWin32.INVALID_HANDLE_VALUE) continue;

                try {
                    IntPtr preparsed;
                    if (!NativeWin32.HidD_GetPreparsedData(h, out preparsed)) continue;
                    try {
                        NativeWin32.HIDP_CAPS caps;
                        if (NativeWin32.HidP_GetCaps(preparsed, out caps) != NativeWin32.HIDP_STATUS_SUCCESS) continue;
                        if (caps.NumberFeatureValueCaps == 0 || caps.FeatureReportByteLength == 0) continue;

                        ushort len = caps.NumberFeatureValueCaps;
                        NativeWin32.HIDP_VALUE_CAPS[] vcaps = new NativeWin32.HIDP_VALUE_CAPS[len];
                        // ReportType 2 = HidP_Feature
                        if (NativeWin32.HidP_GetValueCaps(2, vcaps, ref len, preparsed) != NativeWin32.HIDP_STATUS_SUCCESS) continue;

                        for (int c = 0; c < len; c++) {
                            NativeWin32.HIDP_VALUE_CAPS vc = vcaps[c];
                            bool isBatteryUsage =
                                (vc.UsagePage == 0x0085 && (vc.UsageMin == 0x0065 || vc.UsageMin == 0x0066)) ||
                                (vc.UsagePage == 0x0006 && vc.UsageMin == 0x0020);
                            if (!isBatteryUsage) continue;

                            byte[] report = new byte[caps.FeatureReportByteLength];
                            report[0] = vc.ReportID;
                            if (!NativeWin32.HidD_GetFeature(h, report, (uint)report.Length)) continue;

                            uint rawVal = 0;
                            if (NativeWin32.HidP_GetUsageValue(2, vc.UsagePage, vc.LinkCollection, vc.UsageMin, out rawVal, preparsed, report, (uint)report.Length) != NativeWin32.HIDP_STATUS_SUCCESS) {
                                continue;
                            }

                            int pct = (int)rawVal;
                            if (vc.LogicalMax > vc.LogicalMin && vc.LogicalMax != 100) {
                                double ratio = (double)((int)rawVal - vc.LogicalMin) / (double)(vc.LogicalMax - vc.LogicalMin);
                                pct = (int)Math.Round(ratio * 100.0);
                            }
                            if (pct < 0 || pct > 100) continue;

                            string name = !string.IsNullOrEmpty(dev.ProductName) ? dev.ProductName : string.Format("HID Device {0:X4}:{1:X4}", dev.VendorId, dev.ProductId);
                            string serialPart = !string.IsNullOrEmpty(dev.SerialNumber) ? dev.SerialNumber : "0";
                            BatteryDeviceInfo info = new BatteryDeviceInfo();
                            info.DeviceId = DeviceClassifier.NormalizeId(string.Format("hid:{0:x4}:{1:x4}:{2}", dev.VendorId, dev.ProductId, serialPart));
                            info.Name = name;
                            info.Type = DeviceClassifier.InferTypeFromName(name);
                            info.BatteryLevel = pct;
                            info.IsCharging = false;
                            info.ConnectionType = "wireless_hid";
                            info.Provider = "hid_battery";
                            info.Vendor = !string.IsNullOrEmpty(dev.Manufacturer) ? dev.Manufacturer : "USB HID";
                            info.Vid = dev.VendorId.ToString("X4");
                            info.Pid = dev.ProductId.ToString("X4");
                            results.Add(info);
                            break;
                        }
                    } finally {
                        NativeWin32.HidD_FreePreparsedData(preparsed);
                    }
                } finally {
                    NativeWin32.CloseHandle(h);
                }
            }
            return results;
        }
    }

    internal class LogitechHidppProvider : IBatteryProvider {
        private readonly HidInventory _inv;
        public const ushort VID_LOGITECH = 0x046D;
        private const byte SW_ID = 0x0A;

        private static readonly HashSet<ushort> ReceiverPids = new HashSet<ushort>(new ushort[] {
            0xC52B, 0xC52F, 0xC531, 0xC532, 0xC534, 0xC539, 0xC53A, 0xC53F,
            0xC541, 0xC545, 0xC547, 0xC548, 0xC54D
        });

        private static readonly int[] VoltageCurveMv = new int[] {
            4186, 4067, 3989, 3922, 3859, 3811, 3778, 3751, 3717, 3671, 3646, 3500
        };
        private static readonly int[] VoltageCurvePct = new int[] {
            100, 90, 80, 70, 60, 50, 40, 30, 20, 10, 5, 0
        };

        public LogitechHidppProvider(HidInventory inv) { _inv = inv; }
        public string Name { get { return "logitech"; } }
        public int TimeoutMs { get { return 2000; } }

        public List<BatteryDeviceInfo> Query() {
            List<BatteryDeviceInfo> results = new List<BatteryDeviceInfo>();
            HashSet<string> probedPaths = new HashSet<string>();
            List<HidDeviceEntry> devices = _inv.GetDevicesSnapshot();

            for (int i = 0; i < devices.Count; i++) {
                HidDeviceEntry dev = devices[i];
                if (dev.VendorId != VID_LOGITECH) continue;
                // Strictly Logitech vendor HID++ collection (0xFF00), never mouse/keyboard input
                if (dev.UsagePage != 0xFF00) continue;
                if (dev.OutputReportLength < 20 && dev.OutputReportLength < 7) continue;
                if (!probedPaths.Add(dev.Path.ToLowerInvariant())) continue;

                bool useLong = dev.OutputReportLength >= 20 && dev.InputReportLength >= 20;
                if (!useLong) continue; // HID++ 2.0 long reports (0x11, 20 bytes) cover all modern Lightspeed/Bolt/Unifying

                IntPtr h = NativeWin32.CreateFileW(
                    dev.Path,
                    NativeWin32.GENERIC_READ | NativeWin32.GENERIC_WRITE,
                    NativeWin32.FILE_SHARE_READ | NativeWin32.FILE_SHARE_WRITE,
                    IntPtr.Zero,
                    NativeWin32.OPEN_EXISTING,
                    NativeWin32.FILE_FLAG_OVERLAPPED,
                    IntPtr.Zero);
                if (h == IntPtr.Zero || h == NativeWin32.INVALID_HANDLE_VALUE) continue;

                try {
                    bool isReceiver = ReceiverPids.Contains(dev.ProductId);
                    List<byte> deviceIndices = new List<byte>();
                    if (isReceiver) {
                        for (byte slot = 1; slot <= 6; slot++) deviceIndices.Add(slot);
                        deviceIndices.Add(0xFF);
                    } else {
                        deviceIndices.Add(0xFF);
                    }

                    for (int k = 0; k < deviceIndices.Count; k++) {
                        byte devIdx = deviceIndices[k];
                        BatteryDeviceInfo info = QueryHidppDevice(h, dev, devIdx);
                        if (info != null) {
                            results.Add(info);
                        }
                    }
                } finally {
                    NativeWin32.CloseHandle(h);
                }
            }
            return results;
        }

        private BatteryDeviceInfo QueryHidppDevice(IntPtr h, HidDeviceEntry dev, byte devIdx) {
            // 1. Ping root feature 0x00, func 0x01 (getProtocolVersion)
            byte[] pingResp = SendHidpp20(h, devIdx, 0x00, 0x01, new byte[] { 0x00, 0x00, 0xAA }, 120);
            if (pingResp == null || pingResp.Length < 7) return null;
            if (pingResp[2] == 0x8F || pingResp[2] == 0xFF) return null; // Error / offline / HID++ 1.0 only
            if (pingResp[4] < 2) return null; // Protocol < 2.0

            int batteryPct = -1;
            bool isCharging = false;

            // 2. Try UNIFIED_BATTERY (0x1004)
            byte featUnified = GetFeatureIndex(h, devIdx, 0x1004);
            if (featUnified != 0) {
                byte[] resp = SendHidpp20(h, devIdx, featUnified, 0x01, null, 150);
                if (resp != null && resp.Length >= 7) {
                    int soc = resp[4];
                    byte chgStatus = resp[6];
                    if (soc >= 0 && soc <= 100) {
                        batteryPct = soc;
                        isCharging = (chgStatus == 1 || chgStatus == 2 || chgStatus == 3 || chgStatus == 4);
                    }
                }
            }

            // 3. Fallback: BATTERY_VOLTAGE (0x1001)
            if (batteryPct < 0) {
                byte featVoltage = GetFeatureIndex(h, devIdx, 0x1001);
                if (featVoltage != 0) {
                    byte[] resp = SendHidpp20(h, devIdx, featVoltage, 0x00, null, 150);
                    if (resp != null && resp.Length >= 7) {
                        int mv = (resp[4] << 8) | resp[5];
                        byte flags = resp[6];
                        if (mv >= 3000 && mv <= 4500) {
                            batteryPct = VoltageToPercent(mv);
                            isCharging = (flags & 0x80) != 0;
                        }
                    }
                }
            }

            // 4. Fallback: BATTERY_STATUS (0x1000)
            if (batteryPct < 0) {
                byte featStatus = GetFeatureIndex(h, devIdx, 0x1000);
                if (featStatus != 0) {
                    byte[] resp = SendHidpp20(h, devIdx, featStatus, 0x00, null, 150);
                    if (resp != null && resp.Length >= 7) {
                        int lvl = resp[4];
                        byte st = resp[6];
                        if (lvl >= 0 && lvl <= 100) {
                            batteryPct = lvl;
                            isCharging = (st == 1 || st == 2 || st == 3 || st == 4);
                        }
                    }
                }
            }

            // No battery feature -> wired device, cleanly skip!
            if (batteryPct < 0) return null;

            string modelName = null;
            string devType = "other";

            // 5. Query DEVICE_NAME_AND_TYPE (0x0005)
            byte featName = GetFeatureIndex(h, devIdx, 0x0005);
            if (featName != 0) {
                byte[] countResp = SendHidpp20(h, devIdx, featName, 0x00, null, 120);
                if (countResp != null && countResp.Length >= 5) {
                    int nameLen = countResp[4];
                    if (nameLen > 0 && nameLen <= 64) {
                        StringBuilder sb = new StringBuilder();
                        int offset = 0;
                        while (offset < nameLen) {
                            byte[] chunkResp = SendHidpp20(h, devIdx, featName, 0x01, new byte[] { (byte)offset }, 120);
                            if (chunkResp == null || chunkResp.Length < 5) break;
                            int take = Math.Min(16, nameLen - offset);
                            for (int b = 0; b < take && (4 + b) < chunkResp.Length; b++) {
                                byte ch = chunkResp[4 + b];
                                if (ch == 0) break;
                                sb.Append((char)ch);
                            }
                            offset += 16;
                        }
                        string resolved = sb.ToString().Trim();
                        if (!string.IsNullOrEmpty(resolved)) modelName = resolved;
                    }
                }

                byte[] typeResp = SendHidpp20(h, devIdx, featName, 0x02, null, 120);
                if (typeResp != null && typeResp.Length >= 5) {
                    byte t = typeResp[4];
                    if (t == 0 || t == 2) devType = "keyboard";
                    else if (t == 3 || t == 4 || t == 5) devType = "mouse";
                    else if (t == 8) devType = "headset";
                }
            }

            if (string.IsNullOrEmpty(modelName)) {
                modelName = !string.IsNullOrEmpty(dev.ProductName) ? dev.ProductName : string.Format("Logitech Wireless ({0:X4})", dev.ProductId);
            }
            if (!modelName.StartsWith("Logitech", StringComparison.OrdinalIgnoreCase)) {
                modelName = "Logitech " + modelName;
            }
            if (devType == "other") {
                devType = DeviceClassifier.InferTypeFromName(modelName);
            }

            string idSuffix = !string.IsNullOrEmpty(dev.SerialNumber) ? dev.SerialNumber : devIdx.ToString("x2");
            BatteryDeviceInfo info = new BatteryDeviceInfo();
            info.DeviceId = DeviceClassifier.NormalizeId(string.Format("hid:046d:{0:x4}:{1}:{2:x2}", dev.ProductId, idSuffix, devIdx));
            info.Name = modelName;
            info.Type = devType;
            info.BatteryLevel = batteryPct;
            info.IsCharging = isCharging;
            info.ConnectionType = "wireless_hid";
            info.Provider = "logitech";
            info.Vendor = "Logitech";
            info.Vid = "046D";
            info.Pid = dev.ProductId.ToString("X4");
            return info;
        }

        private byte GetFeatureIndex(IntPtr h, byte devIdx, ushort featureId) {
            byte[] resp = SendHidpp20(h, devIdx, 0x00, 0x00, new byte[] { (byte)(featureId >> 8), (byte)(featureId & 0xFF) }, 120);
            if (resp == null || resp.Length < 5) return 0;
            if (resp[2] == 0x8F || resp[2] == 0xFF) return 0;
            return resp[4];
        }

        private byte[] SendHidpp20(IntPtr h, byte devIdx, byte featureIdx, byte funcId, byte[] args, int timeoutMs) {
            byte[] pkt = new byte[20];
            pkt[0] = 0x11; // Long HID++ report
            pkt[1] = devIdx;
            pkt[2] = featureIdx;
            pkt[3] = (byte)((funcId << 4) | (SW_ID & 0x0F));
            if (args != null) {
                int count = Math.Min(args.Length, 16);
                Array.Copy(args, 0, pkt, 4, count);
            }

            NativeWin32.HidD_FlushQueue(h);
            if (!NativeWin32.OverlappedWrite(h, pkt, timeoutMs)) return null;

            byte[] rx = new byte[20];
            for (int attempt = 0; attempt < 5; attempt++) {
                int read = NativeWin32.OverlappedRead(h, rx, timeoutMs);
                if (read < 7) return null;
                if ((rx[0] == 0x10 || rx[0] == 0x11) && rx[1] == devIdx) {
                    if (rx[2] == 0x8F || rx[2] == 0xFF) return rx; // Error reply for this device
                    if (rx[2] == featureIdx && (rx[3] & 0x0F) == SW_ID) {
                        return rx;
                    }
                }
            }
            return null;
        }

        private static int VoltageToPercent(int mv) {
            if (mv >= VoltageCurveMv[0]) return 100;
            int last = VoltageCurveMv.Length - 1;
            if (mv <= VoltageCurveMv[last]) return 0;
            for (int i = 0; i < last; i++) {
                if (mv <= VoltageCurveMv[i] && mv >= VoltageCurveMv[i + 1]) {
                    double frac = (double)(mv - VoltageCurveMv[i + 1]) / (double)(VoltageCurveMv[i] - VoltageCurveMv[i + 1]);
                    return (int)Math.Round(VoltageCurvePct[i + 1] + frac * (VoltageCurvePct[i] - VoltageCurvePct[i + 1]));
                }
            }
            return 50;
        }
    }

    internal class SteelSeriesHidProvider : IBatteryProvider {
        private readonly HidInventory _inv;
        public const ushort VID_STEELSERIES = 0x1038;

        private enum SsProto {
            Arctis7,
            Arctis1Or7X,
            NovaOr7Plus,
            MouseQuantumWireless,
            MouseQuantumWired,
            MouseLegacyAA
        }

        private struct SsModel {
            public string Name;
            public string Type;
            public SsProto Proto;
            public SsModel(string n, string t, SsProto p) { Name = n; Type = t; Proto = p; }
        }

        private static readonly Dictionary<ushort, SsModel> KnownModels = new Dictionary<ushort, SsModel>() {
            // Headsets
            { 0x1260, new SsModel("SteelSeries Arctis 7", "headset", SsProto.Arctis7) },
            { 0x12AD, new SsModel("SteelSeries Arctis 7 (2019)", "headset", SsProto.Arctis7) },
            { 0x12C2, new SsModel("SteelSeries Arctis 9", "headset", SsProto.Arctis7) },
            { 0x12B3, new SsModel("SteelSeries Arctis 1 Wireless", "headset", SsProto.Arctis1Or7X) },
            { 0x12D5, new SsModel("SteelSeries Arctis 7P", "headset", SsProto.Arctis1Or7X) },
            { 0x12D7, new SsModel("SteelSeries Arctis 7X", "headset", SsProto.Arctis1Or7X) },
            { 0x220E, new SsModel("SteelSeries Arctis 7+", "headset", SsProto.NovaOr7Plus) },
            { 0x2202, new SsModel("SteelSeries Arctis Nova 7", "headset", SsProto.NovaOr7Plus) },
            { 0x2206, new SsModel("SteelSeries Arctis Nova 7X", "headset", SsProto.NovaOr7Plus) },
            { 0x2232, new SsModel("SteelSeries Arctis Nova 5", "headset", SsProto.NovaOr7Plus) },
            { 0x12E0, new SsModel("SteelSeries Arctis Nova Pro Wireless", "headset", SsProto.NovaOr7Plus) },
            { 0x12E5, new SsModel("SteelSeries Arctis Nova Pro Wireless", "headset", SsProto.NovaOr7Plus) },
            { 0x2258, new SsModel("SteelSeries Arctis Nova 7P", "headset", SsProto.NovaOr7Plus) },

            // Aerox 3 Wireless (2.4 GHz dongle = 0xD2, wired/charging = 0x92)
            { 0x1838, new SsModel("SteelSeries Aerox 3 Wireless", "mouse", SsProto.MouseQuantumWireless) },
            { 0x183A, new SsModel("SteelSeries Aerox 3 Wireless", "mouse", SsProto.MouseQuantumWired) },
            { 0x1878, new SsModel("SteelSeries Aerox 3 Wireless CS2 Edition", "mouse", SsProto.MouseQuantumWireless) },
            { 0x187A, new SsModel("SteelSeries Aerox 3 Wireless CS2 Edition", "mouse", SsProto.MouseQuantumWired) },
            { 0x1890, new SsModel("SteelSeries Aerox 3 Wireless Gen 2", "mouse", SsProto.MouseQuantumWireless) },
            { 0x1892, new SsModel("SteelSeries Aerox 3 Wireless Gen 2", "mouse", SsProto.MouseQuantumWired) },
            { 0x1836, new SsModel("SteelSeries Aerox 3 Wireless", "mouse", SsProto.MouseQuantumWireless) },

            // Aerox 5 Wireless
            { 0x1852, new SsModel("SteelSeries Aerox 5 Wireless", "mouse", SsProto.MouseQuantumWireless) },
            { 0x1854, new SsModel("SteelSeries Aerox 5 Wireless", "mouse", SsProto.MouseQuantumWired) },
            { 0x185C, new SsModel("SteelSeries Aerox 5 Wireless Destiny 2", "mouse", SsProto.MouseQuantumWireless) },
            { 0x185E, new SsModel("SteelSeries Aerox 5 Wireless Destiny 2", "mouse", SsProto.MouseQuantumWired) },
            { 0x1860, new SsModel("SteelSeries Aerox 5 Wireless Diablo IV", "mouse", SsProto.MouseQuantumWireless) },
            { 0x1862, new SsModel("SteelSeries Aerox 5 Wireless Diablo IV", "mouse", SsProto.MouseQuantumWired) },

            // Aerox 9 Wireless
            { 0x1858, new SsModel("SteelSeries Aerox 9 Wireless", "mouse", SsProto.MouseQuantumWireless) },
            { 0x185A, new SsModel("SteelSeries Aerox 9 Wireless", "mouse", SsProto.MouseQuantumWired) },
            { 0x1874, new SsModel("SteelSeries Aerox 9 Wireless WoW Edition", "mouse", SsProto.MouseQuantumWireless) },
            { 0x1876, new SsModel("SteelSeries Aerox 9 Wireless WoW Edition", "mouse", SsProto.MouseQuantumWired) },

            // Prime / Prime Mini Wireless
            { 0x1840, new SsModel("SteelSeries Prime Wireless", "mouse", SsProto.MouseQuantumWireless) },
            { 0x1842, new SsModel("SteelSeries Prime Wireless", "mouse", SsProto.MouseQuantumWired) },
            { 0x1848, new SsModel("SteelSeries Prime Mini Wireless", "mouse", SsProto.MouseQuantumWireless) },
            { 0x184A, new SsModel("SteelSeries Prime Mini Wireless", "mouse", SsProto.MouseQuantumWired) },

            // Rival 3 / 650 Wireless (legacy [0xAA, 0x01] battery query)
            { 0x1830, new SsModel("SteelSeries Rival 3 Wireless", "mouse", SsProto.MouseLegacyAA) },
            { 0x1872, new SsModel("SteelSeries Rival 3 Wireless Gen 2", "mouse", SsProto.MouseLegacyAA) },
            { 0x1726, new SsModel("SteelSeries Rival 650 Wireless", "mouse", SsProto.MouseLegacyAA) },
            { 0x172B, new SsModel("SteelSeries Rival 650 Wireless", "mouse", SsProto.MouseLegacyAA) }
        };

        public SteelSeriesHidProvider(HidInventory inv) { _inv = inv; }
        public string Name { get { return "steelseries"; } }
        public int TimeoutMs { get { return 2500; } }

        public static bool IsKnownProductId(ushort pid) {
            return KnownModels.ContainsKey(pid);
        }

        public static bool IsMi03Interface(string path) {
            return IsMi03Path(path);
        }

        private static bool IsMi03Path(string path) {
            return !string.IsNullOrEmpty(path) && path.IndexOf("mi_03", StringComparison.OrdinalIgnoreCase) >= 0;
        }

        private static bool WriteHidReport(IntPtr h, byte[] tx, int timeoutMs) {
            if (NativeWin32.OverlappedWrite(h, tx, timeoutMs)) return true;
            return NativeWin32.HidD_SetOutputReport(h, tx, (uint)tx.Length);
        }

        private static bool QueryQuantumMouse(IntPtr h, int outLen, int inLen, byte primaryCmd, byte fallbackCmd, out int pct, out bool charging) {
            pct = -1;
            charging = false;

            byte[] cmds = new byte[] { primaryCmd, fallbackCmd };
            byte[] tx = new byte[outLen];
            byte[] rx = new byte[inLen];

            for (int c = 0; c < cmds.Length; c++) {
                byte cmd = cmds[c];
                Array.Clear(tx, 0, tx.Length);
                tx[0] = 0x00;
                tx[1] = cmd;

                NativeWin32.HidD_FlushQueue(h);
                if (!WriteHidReport(h, tx, 200)) continue;

                Stopwatch sw = Stopwatch.StartNew();
                for (int attempt = 0; attempt < 4 && sw.ElapsedMilliseconds < 450; attempt++) {
                    Array.Clear(rx, 0, rx.Length);
                    int n = NativeWin32.OverlappedRead(h, rx, 200);
                    if (n < 3) break;

                    int raw = -1;
                    if (rx[1] == cmd && n >= 3) {
                        raw = rx[2];
                    } else if (rx[0] == cmd && n >= 2) {
                        raw = rx[1];
                    } else {
                        continue;
                    }

                    bool isChg = (raw & 0x80) != 0;
                    int val = raw & 0x7F;
                    if (val == 0) {
                        // Mouse is asleep or disconnected; do not report 0%
                        break;
                    }
                    if (val >= 1 && val <= 21) {
                        pct = (val - 1) * 5;
                        charging = isChg;
                        return true;
                    }
                    if (val > 21 && val <= 100) {
                        pct = val;
                        charging = isChg;
                        return true;
                    }
                }
            }
            return false;
        }

        public List<BatteryDeviceInfo> Query() {
            List<BatteryDeviceInfo> results = new List<BatteryDeviceInfo>();
            HashSet<ushort> foundPids = new HashSet<ushort>();
            List<HidDeviceEntry> candidates = new List<HidDeviceEntry>();
            List<HidDeviceEntry> devices = _inv.GetDevicesSnapshot();

            for (int i = 0; i < devices.Count; i++) {
                HidDeviceEntry dev = devices[i];
                if (dev.VendorId != VID_STEELSERIES) continue;
                if (!KnownModels.ContainsKey(dev.ProductId)) continue;
                // Never touch standard mouse/keyboard/consumer/system input collections
                if (dev.UsagePage == 0x0001 && (dev.Usage == 0x0002 || dev.Usage == 0x0006 || dev.Usage == 0x0080)) continue;
                if (dev.UsagePage == 0x000C) continue;
                if (dev.UsagePage < 0xFF00 && !IsMi03Path(dev.Path)) continue;
                if (dev.OutputReportLength < 2 || dev.InputReportLength < 3) continue;
                candidates.Add(dev);
            }

            // Probe MI_03 (SteelSeries Quantum control interface) before other vendor collections
            candidates.Sort(delegate(HidDeviceEntry a, HidDeviceEntry b) {
                int am = IsMi03Path(a.Path) ? 0 : 1;
                int bm = IsMi03Path(b.Path) ? 0 : 1;
                return am.CompareTo(bm);
            });

            for (int i = 0; i < candidates.Count; i++) {
                HidDeviceEntry dev = candidates[i];
                if (foundPids.Contains(dev.ProductId)) continue;
                SsModel model = KnownModels[dev.ProductId];

                IntPtr h = NativeWin32.CreateFileW(
                    dev.Path,
                    NativeWin32.GENERIC_READ | NativeWin32.GENERIC_WRITE,
                    NativeWin32.FILE_SHARE_READ | NativeWin32.FILE_SHARE_WRITE,
                    IntPtr.Zero,
                    NativeWin32.OPEN_EXISTING,
                    NativeWin32.FILE_FLAG_OVERLAPPED,
                    IntPtr.Zero);
                if (h == IntPtr.Zero || h == NativeWin32.INVALID_HANDLE_VALUE) continue;

                try {
                    int pct = -1;
                    bool charging = false;
                    byte[] tx = new byte[dev.OutputReportLength];
                    byte[] rx = new byte[dev.InputReportLength];

                    if (model.Proto == SsProto.Arctis7) {
                        tx[0] = 0x06;
                        tx[1] = 0x18;
                        NativeWin32.HidD_FlushQueue(h);
                        if (WriteHidReport(h, tx, 200) && NativeWin32.OverlappedRead(h, rx, 200) >= 3) {
                            if (rx[2] <= 100) pct = rx[2];
                        }
                    } else if (model.Proto == SsProto.Arctis1Or7X) {
                        tx[0] = 0x06;
                        tx[1] = 0x12;
                        NativeWin32.HidD_FlushQueue(h);
                        if (WriteHidReport(h, tx, 200) && NativeWin32.OverlappedRead(h, rx, 200) >= 4) {
                            if (rx[2] == 0x03 && rx[3] <= 100) pct = rx[3];
                        }
                    } else if (model.Proto == SsProto.NovaOr7Plus) {
                        tx[0] = 0x00;
                        tx[1] = 0xB0;
                        NativeWin32.HidD_FlushQueue(h);
                        if (WriteHidReport(h, tx, 200) && NativeWin32.OverlappedRead(h, rx, 200) >= 4) {
                            byte status = rx[1];
                            if (status == 0x02 || status == 0x03) {
                                charging = (status == 0x02);
                                int raw = rx[2];
                                if (raw >= 0 && raw <= 4) pct = raw * 25;
                                else if (raw <= 100) pct = raw;
                            }
                        }
                    } else if (model.Proto == SsProto.MouseQuantumWireless) {
                        QueryQuantumMouse(h, dev.OutputReportLength, dev.InputReportLength, 0xD2, 0x92, out pct, out charging);
                    } else if (model.Proto == SsProto.MouseQuantumWired) {
                        QueryQuantumMouse(h, dev.OutputReportLength, dev.InputReportLength, 0x92, 0xD2, out pct, out charging);
                    } else if (model.Proto == SsProto.MouseLegacyAA) {
                        if (tx.Length >= 3) {
                            tx[0] = 0x00;
                            tx[1] = 0xAA;
                            tx[2] = 0x01;
                            NativeWin32.HidD_FlushQueue(h);
                            if (WriteHidReport(h, tx, 200)) {
                                for (int attempt = 0; attempt < 3; attempt++) {
                                    Array.Clear(rx, 0, rx.Length);
                                    int n = NativeWin32.OverlappedRead(h, rx, 200);
                                    if (n < 3) break;
                                    int level = (rx[0] == 0x00) ? rx[1] : rx[0];
                                    bool isChg = (rx[0] == 0x00)
                                        ? (n > 3 && rx[3] != 0)
                                        : (n > 2 && rx[2] != 0);
                                    if (level >= 1 && level <= 100) {
                                        pct = level;
                                        charging = isChg;
                                        break;
                                    }
                                }
                            }
                        }
                    }

                    if (pct >= 0 && pct <= 100) {
                        foundPids.Add(dev.ProductId);
                        BatteryDeviceInfo info = new BatteryDeviceInfo();
                        info.DeviceId = DeviceClassifier.NormalizeId(string.Format("hid:1038:{0:x4}", dev.ProductId));
                        info.Name = !string.IsNullOrEmpty(dev.ProductName) ? dev.ProductName : model.Name;
                        info.Type = model.Type;
                        info.BatteryLevel = pct;
                        info.IsCharging = charging;
                        info.ConnectionType = "wireless_hid";
                        info.Provider = "steelseries";
                        info.Vendor = "SteelSeries";
                        info.Vid = "1038";
                        info.Pid = dev.ProductId.ToString("X4");
                        results.Add(info);
                    }
                } finally {
                    NativeWin32.CloseHandle(h);
                }
            }
            return results;
        }
    }

    internal class HyperXHidProvider : IBatteryProvider {
        private readonly HidInventory _inv;
        public const ushort VID_KINGSTON = 0x0951;
        public const ushort VID_HP_HYPERX = 0x03F0;

        private enum HxProto { CloudFlight, Cloud2Wireless, CloudAlphaWireless, Cloud3Wireless, Pulsefire }

        private struct HxModel {
            public string Name;
            public string Type;
            public HxProto Proto;
            public HxModel(string n, string t, HxProto p) { Name = n; Type = t; Proto = p; }
        }

        // Strictly whitelisted wireless PIDs ONLY (wired HyperX headsets/mics/keyboards are never probed)
        private static readonly Dictionary<uint, HxModel> KnownModels = new Dictionary<uint, HxModel>() {
            { ((uint)VID_KINGSTON << 16) | 0x16C4, new HxModel("HyperX Cloud Flight", "headset", HxProto.CloudFlight) },
            { ((uint)VID_KINGSTON << 16) | 0x1723, new HxModel("HyperX Cloud Flight", "headset", HxProto.CloudFlight) },
            { ((uint)VID_KINGSTON << 16) | 0x16EA, new HxModel("HyperX Cloud Flight S", "headset", HxProto.CloudFlight) },
            { ((uint)VID_KINGSTON << 16) | 0x1718, new HxModel("HyperX Cloud II Wireless", "headset", HxProto.Cloud2Wireless) },
            { ((uint)VID_HP_HYPERX << 16) | 0x018B, new HxModel("HyperX Cloud II Wireless", "headset", HxProto.Cloud2Wireless) },
            { ((uint)VID_HP_HYPERX << 16) | 0x0696, new HxModel("HyperX Cloud II Core Wireless", "headset", HxProto.Cloud2Wireless) },
            { ((uint)VID_HP_HYPERX << 16) | 0x098D, new HxModel("HyperX Cloud Alpha Wireless", "headset", HxProto.CloudAlphaWireless) },
            { ((uint)VID_HP_HYPERX << 16) | 0x05B7, new HxModel("HyperX Cloud III Wireless", "headset", HxProto.Cloud3Wireless) },
            { ((uint)VID_KINGSTON << 16) | 0x16E1, new HxModel("HyperX Pulsefire Dart", "mouse", HxProto.Pulsefire) },
            { ((uint)VID_HP_HYPERX << 16) | 0x0F8F, new HxModel("HyperX Pulsefire Haste Wireless", "mouse", HxProto.Pulsefire) },
            { ((uint)VID_HP_HYPERX << 16) | 0x0D98, new HxModel("HyperX Pulsefire Haste 2 Wireless", "mouse", HxProto.Pulsefire) }
        };

        public HyperXHidProvider(HidInventory inv) { _inv = inv; }
        public string Name { get { return "hyperx"; } }
        public int TimeoutMs { get { return 1500; } }

        public static bool IsKnownProductId(ushort vid, ushort pid) {
            return KnownModels.ContainsKey(((uint)vid << 16) | pid);
        }

        public List<BatteryDeviceInfo> Query() {
            List<BatteryDeviceInfo> results = new List<BatteryDeviceInfo>();
            HashSet<uint> found = new HashSet<uint>();
            List<HidDeviceEntry> devices = _inv.GetDevicesSnapshot();

            for (int i = 0; i < devices.Count; i++) {
                HidDeviceEntry dev = devices[i];
                if (dev.VendorId != VID_KINGSTON && dev.VendorId != VID_HP_HYPERX) continue;
                uint key = ((uint)dev.VendorId << 16) | dev.ProductId;
                HxModel model;
                if (!KnownModels.TryGetValue(key, out model)) continue;
                if (found.Contains(key)) continue;
                if (dev.UsagePage < 0xFF00) continue;
                if (dev.OutputReportLength == 0 || dev.InputReportLength == 0) continue;

                IntPtr h = NativeWin32.CreateFileW(
                    dev.Path,
                    NativeWin32.GENERIC_READ | NativeWin32.GENERIC_WRITE,
                    NativeWin32.FILE_SHARE_READ | NativeWin32.FILE_SHARE_WRITE,
                    IntPtr.Zero,
                    NativeWin32.OPEN_EXISTING,
                    NativeWin32.FILE_FLAG_OVERLAPPED,
                    IntPtr.Zero);
                if (h == IntPtr.Zero || h == NativeWin32.INVALID_HANDLE_VALUE) continue;

                try {
                    int pct = -1;
                    bool charging = false;
                    byte[] tx = new byte[Math.Max((int)dev.OutputReportLength, 64)];
                    byte[] rx = new byte[Math.Max((int)dev.InputReportLength, 64)];

                    if (model.Proto == HxProto.CloudAlphaWireless) {
                        tx[0] = 0x21; tx[1] = 0xBB; tx[2] = 0x0B;
                        NativeWin32.HidD_FlushQueue(h);
                        if (NativeWin32.OverlappedWrite(h, tx, 150) && NativeWin32.OverlappedRead(h, rx, 150) >= 5) {
                            if (rx[0] == 0x21 && rx[1] == 0xBB && rx[2] == 0x0B && rx[3] > 0 && rx[3] <= 100) {
                                pct = rx[3];
                            }
                        }
                    } else if (model.Proto == HxProto.Cloud2Wireless) {
                        tx[0] = 0x06; tx[1] = 0xFF; tx[2] = 0xBB; tx[3] = 0x02;
                        NativeWin32.HidD_FlushQueue(h);
                        if (NativeWin32.OverlappedWrite(h, tx, 150) && NativeWin32.OverlappedRead(h, rx, 150) >= 8) {
                            if (rx[0] == 0x06 && rx[1] == 0xFF && rx[2] == 0xBB && rx[7] <= 100 && rx[7] > 0) {
                                pct = rx[7];
                            }
                        }
                    } else if (model.Proto == HxProto.CloudFlight) {
                        tx[0] = 0x21; tx[1] = 0xFF; tx[2] = 0x05;
                        NativeWin32.HidD_FlushQueue(h);
                        if (NativeWin32.OverlappedWrite(h, tx, 150) && NativeWin32.OverlappedRead(h, rx, 150) >= 5) {
                            if (rx[3] == 0x10) {
                                charging = true;
                                pct = Math.Min(100, (int)rx[4]);
                            } else if (rx[3] == 0x0E || rx[3] == 0x0F) {
                                int mv = (rx[3] << 8) | rx[4];
                                pct = Math.Max(0, Math.Min(100, (mv - 3500) * 100 / 650));
                            }
                        }
                    } else if (model.Proto == HxProto.Cloud3Wireless) {
                        tx[0] = 0x66; tx[1] = 0x89;
                        NativeWin32.HidD_FlushQueue(h);
                        if (NativeWin32.OverlappedWrite(h, tx, 150) && NativeWin32.OverlappedRead(h, rx, 150) >= 5) {
                            if (rx[0] == 0x66 && rx[1] == 0x89 && rx[4] <= 100 && rx[4] > 0) {
                                pct = rx[4];
                            }
                        }
                    } else if (model.Proto == HxProto.Pulsefire) {
                        tx[0] = 0x00; tx[1] = 0x51;
                        NativeWin32.HidD_FlushQueue(h);
                        if (NativeWin32.OverlappedWrite(h, tx, 150) && NativeWin32.OverlappedRead(h, rx, 150) >= 5) {
                            if (rx[1] == 0x51 && rx[3] <= 100 && rx[3] > 0) {
                                pct = rx[3];
                                charging = (rx[4] == 1);
                            }
                        }
                    }

                    if (pct >= 0 && pct <= 100) {
                        found.Add(key);
                        BatteryDeviceInfo info = new BatteryDeviceInfo();
                        info.DeviceId = DeviceClassifier.NormalizeId(string.Format("hid:{0:x4}:{1:x4}", dev.VendorId, dev.ProductId));
                        info.Name = !string.IsNullOrEmpty(dev.ProductName) ? dev.ProductName : model.Name;
                        info.Type = model.Type;
                        info.BatteryLevel = pct;
                        info.IsCharging = charging;
                        info.ConnectionType = "wireless_hid";
                        info.Provider = "hyperx";
                        info.Vendor = "HyperX";
                        info.Vid = dev.VendorId.ToString("X4");
                        info.Pid = dev.ProductId.ToString("X4");
                        results.Add(info);
                    }
                } finally {
                    NativeWin32.CloseHandle(h);
                }
            }
            return results;
        }
    }

    internal class CorsairHidProvider : IBatteryProvider {
        private readonly HidInventory _inv;
        public const ushort VID_CORSAIR = 0x1B1C;

        private enum CorProto { Bragi, LegacyHeadset }

        private struct CorModel {
            public string Name;
            public string Type;
            public CorProto Proto;
            public CorModel(string n, string t, CorProto p) { Name = n; Type = t; Proto = p; }
        }

        private static readonly Dictionary<ushort, CorModel> KnownModels = new Dictionary<ushort, CorModel>() {
            { 0x0A14, new CorModel("Corsair Void Wireless", "headset", CorProto.LegacyHeadset) },
            { 0x0A1A, new CorModel("Corsair Void Pro Wireless", "headset", CorProto.LegacyHeadset) },
            { 0x0A38, new CorModel("Corsair HS70 Wireless", "headset", CorProto.LegacyHeadset) },
            { 0x0A4F, new CorModel("Corsair HS70 Pro Wireless", "headset", CorProto.LegacyHeadset) },
            { 0x0A55, new CorModel("Corsair Void Elite Wireless", "headset", CorProto.LegacyHeadset) },
            { 0x0A41, new CorModel("Corsair Virtuoso Wireless", "headset", CorProto.Bragi) },
            { 0x0A42, new CorModel("Corsair Virtuoso Wireless", "headset", CorProto.Bragi) },
            { 0x0A43, new CorModel("Corsair Virtuoso SE Wireless", "headset", CorProto.Bragi) },
            { 0x0A44, new CorModel("Corsair Virtuoso SE Wireless", "headset", CorProto.Bragi) },
            { 0x0A64, new CorModel("Corsair Virtuoso XT", "headset", CorProto.Bragi) },
            { 0x0A6B, new CorModel("Corsair HS80 RGB Wireless", "headset", CorProto.Bragi) },
            { 0x0A6C, new CorModel("Corsair HS80 RGB Wireless", "headset", CorProto.Bragi) },
            { 0x1B7E, new CorModel("Corsair Dark Core RGB Pro", "mouse", CorProto.Bragi) },
            { 0x1B80, new CorModel("Corsair Dark Core RGB Pro SE", "mouse", CorProto.Bragi) },
            { 0x1B5E, new CorModel("Corsair Harpoon RGB Wireless", "mouse", CorProto.Bragi) },
            { 0x1B66, new CorModel("Corsair Ironclaw RGB Wireless", "mouse", CorProto.Bragi) },
            { 0x1B7A, new CorModel("Corsair Katar Pro Wireless", "mouse", CorProto.Bragi) },
            { 0x1B98, new CorModel("Corsair Sabre RGB Pro Wireless", "mouse", CorProto.Bragi) },
            { 0x1BA6, new CorModel("Corsair Slipstream Receiver", "other", CorProto.Bragi) }
        };

        public CorsairHidProvider(HidInventory inv) { _inv = inv; }
        public string Name { get { return "corsair"; } }
        public int TimeoutMs { get { return 1500; } }

        public static bool IsKnownProductId(ushort pid) {
            return KnownModels.ContainsKey(pid);
        }

        public List<BatteryDeviceInfo> Query() {
            List<BatteryDeviceInfo> results = new List<BatteryDeviceInfo>();
            HashSet<ushort> foundPids = new HashSet<ushort>();
            List<HidDeviceEntry> devices = _inv.GetDevicesSnapshot();

            for (int i = 0; i < devices.Count; i++) {
                HidDeviceEntry dev = devices[i];
                if (dev.VendorId != VID_CORSAIR) continue;
                CorModel model;
                if (!KnownModels.TryGetValue(dev.ProductId, out model)) continue;
                if (foundPids.Contains(dev.ProductId)) continue;
                if (dev.UsagePage != 0xFF42 && dev.UsagePage != 0xFF00) continue;
                if (dev.OutputReportLength < 32 || dev.InputReportLength < 32) continue;

                IntPtr h = NativeWin32.CreateFileW(
                    dev.Path,
                    NativeWin32.GENERIC_READ | NativeWin32.GENERIC_WRITE,
                    NativeWin32.FILE_SHARE_READ | NativeWin32.FILE_SHARE_WRITE,
                    IntPtr.Zero,
                    NativeWin32.OPEN_EXISTING,
                    NativeWin32.FILE_FLAG_OVERLAPPED,
                    IntPtr.Zero);
                if (h == IntPtr.Zero || h == NativeWin32.INVALID_HANDLE_VALUE) continue;

                try {
                    int pct = -1;
                    bool charging = false;
                    byte[] tx = new byte[dev.OutputReportLength];
                    byte[] rx = new byte[dev.InputReportLength];

                    if (model.Proto == CorProto.LegacyHeadset) {
                        tx[0] = 0xC9;
                        tx[1] = 0x64;
                        NativeWin32.HidD_FlushQueue(h);
                        if (NativeWin32.OverlappedWrite(h, tx, 150) && NativeWin32.OverlappedRead(h, rx, 150) >= 5) {
                            byte state = rx[4];
                            if (state == 0x01 || state == 0x04 || state == 0x05) {
                                byte raw = rx[2];
                                charging = (raw & 0x80) != 0 || state == 0x04;
                                int val = raw & 0x7F;
                                if (val >= 0 && val <= 100) pct = val;
                            }
                        }
                    } else if (model.Proto == CorProto.Bragi) {
                        // GET_PROPERTY 0x02, property 0x0F (Battery Level permille 0..1000)
                        tx[0] = 0x00;
                        tx[1] = 0x08; // Direct device
                        tx[2] = 0x02; // GET_PROPERTY
                        tx[3] = 0x0F; // BatteryLevel
                        tx[4] = 0x00;
                        NativeWin32.HidD_FlushQueue(h);
                        if (NativeWin32.OverlappedWrite(h, tx, 150) && NativeWin32.OverlappedRead(h, rx, 150) >= 6) {
                            if (rx[2] == 0x02 && rx[3] == 0x00) {
                                int permille = rx[4] | (rx[5] << 8);
                                if (permille >= 0 && permille <= 1000) {
                                    pct = (int)Math.Round(permille / 10.0);
                                    // Query charging status (property 0x10)
                                    Array.Clear(tx, 0, tx.Length);
                                    tx[1] = 0x08; tx[2] = 0x02; tx[3] = 0x10;
                                    if (NativeWin32.OverlappedWrite(h, tx, 120) && NativeWin32.OverlappedRead(h, rx, 120) >= 5) {
                                        if (rx[2] == 0x02 && rx[3] == 0x00) {
                                            charging = (rx[4] == 1 || rx[4] == 3);
                                        }
                                    }
                                }
                            }
                        }
                    }

                    if (pct >= 0 && pct <= 100) {
                        foundPids.Add(dev.ProductId);
                        BatteryDeviceInfo info = new BatteryDeviceInfo();
                        info.DeviceId = DeviceClassifier.NormalizeId(string.Format("hid:1b1c:{0:x4}", dev.ProductId));
                        info.Name = !string.IsNullOrEmpty(dev.ProductName) ? dev.ProductName : model.Name;
                        info.Type = model.Type != "other" ? model.Type : DeviceClassifier.InferTypeFromName(info.Name);
                        info.BatteryLevel = pct;
                        info.IsCharging = charging;
                        info.ConnectionType = "wireless_hid";
                        info.Provider = "corsair";
                        info.Vendor = "Corsair";
                        info.Vid = "1B1C";
                        info.Pid = dev.ProductId.ToString("X4");
                        results.Add(info);
                    }
                } finally {
                    NativeWin32.CloseHandle(h);
                }
            }
            return results;
        }
    }

    internal class RazerHidProvider : IBatteryProvider {
        private readonly HidInventory _inv;
        public const ushort VID_RAZER = 0x1532;

        private struct RzModel {
            public string Name;
            public string Type;
            public byte TxId;
            public RzModel(string n, string t, byte txId) { Name = n; Type = t; TxId = txId; }
        }

        private static readonly Dictionary<ushort, RzModel> KnownModels = new Dictionary<ushort, RzModel>() {
            { 0x007B, new RzModel("Razer Viper Ultimate", "mouse", 0x3F) },
            { 0x007A, new RzModel("Razer Viper Ultimate (Wired)", "mouse", 0x3F) },
            { 0x00A6, new RzModel("Razer Viper V2 Pro", "mouse", 0x1F) },
            { 0x00A5, new RzModel("Razer Viper V2 Pro (Wired)", "mouse", 0x1F) },
            { 0x00C1, new RzModel("Razer Viper V3 Pro", "mouse", 0x1F) },
            { 0x00C0, new RzModel("Razer Viper V3 Pro (Wired)", "mouse", 0x1F) },
            { 0x00B8, new RzModel("Razer Viper V3 HyperSpeed", "mouse", 0x1F) },
            { 0x007D, new RzModel("Razer DeathAdder V2 Pro", "mouse", 0x3F) },
            { 0x00B7, new RzModel("Razer DeathAdder V3 Pro", "mouse", 0x1F) },
            { 0x00B6, new RzModel("Razer DeathAdder V3 Pro (Wired)", "mouse", 0x1F) },
            { 0x00C2, new RzModel("Razer DeathAdder V3 HyperSpeed", "mouse", 0x1F) },
            { 0x0088, new RzModel("Razer Basilisk Ultimate", "mouse", 0x3F) },
            { 0x00AB, new RzModel("Razer Basilisk V3 Pro", "mouse", 0x1F) },
            { 0x0083, new RzModel("Razer Basilisk X HyperSpeed", "mouse", 0x1F) },
            { 0x0090, new RzModel("Razer Naga Pro", "mouse", 0x1F) },
            { 0x00A8, new RzModel("Razer Naga V2 Pro", "mouse", 0x1F) },
            { 0x0094, new RzModel("Razer Orochi V2", "mouse", 0x1F) },
            { 0x00B0, new RzModel("Razer Cobra Pro", "mouse", 0x1F) },
            { 0x0528, new RzModel("Razer BlackShark V2 Pro", "headset", 0x1F) },
            { 0x0555, new RzModel("Razer BlackShark V2 Pro (2023)", "headset", 0x1F) },
            { 0x025A, new RzModel("Razer BlackWidow V3 Pro", "keyboard", 0x1F) },
            { 0x0271, new RzModel("Razer BlackWidow V3 Mini", "keyboard", 0x1F) }
        };

        public RazerHidProvider(HidInventory inv) { _inv = inv; }
        public string Name { get { return "razer"; } }
        public int TimeoutMs { get { return 1800; } }

        public static bool IsKnownProductId(ushort pid) {
            return KnownModels.ContainsKey(pid);
        }

        public List<BatteryDeviceInfo> Query() {
            List<BatteryDeviceInfo> results = new List<BatteryDeviceInfo>();
            HashSet<ushort> foundPids = new HashSet<ushort>();
            List<HidDeviceEntry> devices = _inv.GetDevicesSnapshot();

            for (int i = 0; i < devices.Count; i++) {
                HidDeviceEntry dev = devices[i];
                if (dev.VendorId != VID_RAZER) continue;
                RzModel model;
                if (!KnownModels.TryGetValue(dev.ProductId, out model)) continue;
                if (foundPids.Contains(dev.ProductId)) continue;
                // Strictly vendor-defined HID collection (UsagePage >= 0xFF00) & feature-report control interface (91 bytes = 1 reportId + 90 payload)
                if (dev.UsagePage < 0xFF00) continue;
                if (dev.FeatureReportLength < 91) continue;
                if (dev.UsagePage == 0x0001 && (dev.Usage == 0x0002 || dev.Usage == 0x0006)) continue;

                IntPtr h = NativeWin32.CreateFileW(
                    dev.Path,
                    0,
                    NativeWin32.FILE_SHARE_READ | NativeWin32.FILE_SHARE_WRITE,
                    IntPtr.Zero,
                    NativeWin32.OPEN_EXISTING,
                    0,
                    IntPtr.Zero);
                if (h == IntPtr.Zero || h == NativeWin32.INVALID_HANDLE_VALUE) continue;

                try {
                    byte[] battResp = SendRazerFeature(h, model.TxId, 0x07, 0x80, 0x02);
                    if (battResp != null && battResp[1] == 0x02 && battResp[7] == 0x07 && battResp[8] == 0x80) {
                        int rawLevel = battResp[10]; // 0..255
                        if (rawLevel > 0 || battResp[9] == 0x00) {
                            int pct = (int)Math.Round(rawLevel * 100.0 / 255.0);
                            pct = Math.Max(0, Math.Min(100, pct));

                            bool charging = false;
                            byte[] chgResp = SendRazerFeature(h, model.TxId, 0x07, 0x84, 0x02);
                            if (chgResp != null && chgResp[1] == 0x02 && chgResp[7] == 0x07 && chgResp[8] == 0x84) {
                                charging = (chgResp[10] == 1);
                            }

                            foundPids.Add(dev.ProductId);
                            BatteryDeviceInfo info = new BatteryDeviceInfo();
                            info.DeviceId = DeviceClassifier.NormalizeId(string.Format("hid:1532:{0:x4}", dev.ProductId));
                            info.Name = !string.IsNullOrEmpty(dev.ProductName) ? dev.ProductName : model.Name;
                            info.Type = model.Type;
                            info.BatteryLevel = pct;
                            info.IsCharging = charging;
                            info.ConnectionType = "wireless_hid";
                            info.Provider = "razer";
                            info.Vendor = "Razer";
                            info.Vid = "1532";
                            info.Pid = dev.ProductId.ToString("X4");
                            results.Add(info);
                        }
                    }
                } finally {
                    NativeWin32.CloseHandle(h);
                }
            }
            return results;
        }

        private static byte[] SendRazerFeature(IntPtr h, byte txId, byte cmdClass, byte cmdId, byte dataSize) {
            byte[] req = new byte[91];
            req[0] = 0x00; // Report ID
            req[1] = 0x00; // Status: new command
            req[2] = txId; // Transaction ID
            req[6] = dataSize;
            req[7] = cmdClass;
            req[8] = cmdId;
            // XOR CRC over payload bytes [3..88] (offset +1 due to reportId at index 0)
            byte crc = 0;
            for (int i = 3; i <= 88; i++) {
                crc ^= req[i];
            }
            req[89] = crc;

            if (!NativeWin32.HidD_SetFeature(h, req, (uint)req.Length)) return null;
            Thread.Sleep(25);
            byte[] resp = new byte[91];
            resp[0] = 0x00;
            if (!NativeWin32.HidD_GetFeature(h, resp, (uint)resp.Length)) return null;
            return resp;
        }
    }

    internal static class JsonHelper {
        public static string Escape(string s) {
            if (s == null) return string.Empty;
            StringBuilder sb = new StringBuilder(s.Length + 8);
            for (int i = 0; i < s.Length; i++) {
                char c = s[i];
                switch (c) {
                    case '\\': sb.Append("\\\\"); break;
                    case '"': sb.Append("\\\""); break;
                    case '\b': sb.Append("\\b"); break;
                    case '\f': sb.Append("\\f"); break;
                    case '\n': sb.Append("\\n"); break;
                    case '\r': sb.Append("\\r"); break;
                    case '\t': sb.Append("\\t"); break;
                    default:
                        if (c < 0x20) {
                            sb.AppendFormat("\\u{0:x4}", (int)c);
                        } else {
                            sb.Append(c);
                        }
                        break;
                }
            }
            return sb.ToString();
        }

        public static string SerializeResult(List<BatteryDeviceInfo> devices, long durationMs, List<string> errors) {
            StringBuilder sb = new StringBuilder();
            sb.Append("{\"devices\":[");
            for (int i = 0; i < devices.Count; i++) {
                if (i > 0) sb.Append(",");
                BatteryDeviceInfo d = devices[i];
                sb.Append("{");
                sb.Append("\"deviceId\":\"").Append(Escape(d.DeviceId)).Append("\",");
                sb.Append("\"name\":\"").Append(Escape(d.Name)).Append("\",");
                sb.Append("\"type\":\"").Append(Escape(d.Type)).Append("\",");
                sb.Append("\"batteryLevel\":").Append(d.BatteryLevel).Append(",");
                sb.Append("\"isCharging\":").Append(d.IsCharging ? "true" : "false").Append(",");
                sb.Append("\"connectionType\":\"").Append(Escape(d.ConnectionType)).Append("\",");
                sb.Append("\"provider\":\"").Append(Escape(d.Provider)).Append("\",");
                sb.Append("\"vendor\":\"").Append(Escape(d.Vendor ?? string.Empty)).Append("\"");
                if (!string.IsNullOrEmpty(d.Vid)) {
                    sb.Append(",\"vid\":\"").Append(Escape(d.Vid)).Append("\"");
                }
                if (!string.IsNullOrEmpty(d.Pid)) {
                    sb.Append(",\"pid\":\"").Append(Escape(d.Pid)).Append("\"");
                }
                sb.Append("}");
            }
            sb.Append("],\"scannedAt\":\"").Append(DateTime.UtcNow.ToString("yyyy-MM-ddTHH:mm:ss.fffZ")).Append("\",");
            sb.Append("\"durationMs\":").Append(durationMs).Append(",\"errors\":[");
            for (int i = 0; i < errors.Count; i++) {
                if (i > 0) sb.Append(",");
                sb.Append("\"").Append(Escape(errors[i])).Append("\"");
            }
            sb.Append("]}");
            return sb.ToString();
        }

        public static string SerializeDiagResult(
            List<DiagPnpCandidate> pnpCandidates,
            List<DiagHidInterface> hidInterfaces,
            int skippedStandardInputCount,
            long durationMs,
            List<string> errors) {

            StringBuilder sb = new StringBuilder();
            sb.Append("{\"ok\":true,\"mode\":\"diag\",\"timestamp\":\"");
            sb.Append(DateTime.UtcNow.ToString("yyyy-MM-ddTHH:mm:ss.fffZ", CultureInfo.InvariantCulture));
            sb.Append("\",\"pnpCandidates\":[");
            if (pnpCandidates != null) {
                for (int i = 0; i < pnpCandidates.Count; i++) {
                    if (i > 0) sb.Append(",");
                    DiagPnpCandidate p = pnpCandidates[i];
                    sb.Append("{");
                    sb.Append("\"name\":\"").Append(Escape(p.Name ?? string.Empty)).Append("\",");
                    sb.Append("\"className\":\"").Append(Escape(p.ClassName ?? string.Empty)).Append("\",");
                    sb.Append("\"status\":\"").Append(Escape(p.Status ?? string.Empty)).Append("\",");
                    sb.Append("\"batteryPercent\":");
                    if (p.BatteryPercent.HasValue) {
                        sb.Append(p.BatteryPercent.Value.ToString(CultureInfo.InvariantCulture));
                    } else {
                        sb.Append("null");
                    }
                    sb.Append(",\"providerMatched\":\"").Append(Escape(p.ProviderMatched ?? string.Empty)).Append("\"");
                    sb.Append("}");
                }
            }
            sb.Append("],\"hidInterfaces\":[");
            if (hidInterfaces != null) {
                for (int i = 0; i < hidInterfaces.Count; i++) {
                    if (i > 0) sb.Append(",");
                    DiagHidInterface h = hidInterfaces[i];
                    sb.Append("{");
                    sb.Append("\"vid\":\"").Append(string.Format(CultureInfo.InvariantCulture, "0x{0:X4}", h.VendorId)).Append("\",");
                    sb.Append("\"pid\":\"").Append(string.Format(CultureInfo.InvariantCulture, "0x{0:X4}", h.ProductId)).Append("\",");
                    sb.Append("\"usagePage\":\"").Append(string.Format(CultureInfo.InvariantCulture, "0x{0:X4}", h.UsagePage)).Append("\",");
                    sb.Append("\"usage\":\"").Append(string.Format(CultureInfo.InvariantCulture, "0x{0:X4}", h.Usage)).Append("\",");
                    sb.Append("\"outputReportLength\":").Append(h.OutputReportLength.ToString(CultureInfo.InvariantCulture)).Append(",");
                    sb.Append("\"inputReportLength\":").Append(h.InputReportLength.ToString(CultureInfo.InvariantCulture)).Append(",");
                    sb.Append("\"featureReportLength\":").Append(h.FeatureReportLength.ToString(CultureInfo.InvariantCulture)).Append(",");
                    sb.Append("\"productName\":\"").Append(Escape(h.ProductName ?? string.Empty)).Append("\",");
                    sb.Append("\"providerMatched\":\"").Append(Escape(h.ProviderMatched ?? string.Empty)).Append("\",");
                    sb.Append("\"skipReason\":\"").Append(Escape(h.SkipReason ?? string.Empty)).Append("\"");
                    sb.Append("}");
                }
            }
            int pnpCount = pnpCandidates != null ? pnpCandidates.Count : 0;
            int hidCount = hidInterfaces != null ? hidInterfaces.Count : 0;
            sb.Append("],\"summary\":{");
            sb.Append("\"pnpCount\":").Append(pnpCount.ToString(CultureInfo.InvariantCulture)).Append(",");
            sb.Append("\"hidCount\":").Append(hidCount.ToString(CultureInfo.InvariantCulture)).Append(",");
            sb.Append("\"skippedStandardInputCount\":").Append(skippedStandardInputCount.ToString(CultureInfo.InvariantCulture)).Append(",");
            sb.Append("\"durationMs\":").Append(durationMs.ToString(CultureInfo.InvariantCulture));
            sb.Append("}");
            if (errors != null && errors.Count > 0) {
                sb.Append(",\"errors\":[");
                for (int i = 0; i < errors.Count; i++) {
                    if (i > 0) sb.Append(",");
                    sb.Append("\"").Append(Escape(errors[i])).Append("\"");
                }
                sb.Append("]");
            }
            sb.Append("}");
            return sb.ToString();
        }
    }

    public class Program {
        public static void Main(string[] args) {
            try {
                Console.OutputEncoding = Encoding.UTF8;
            } catch {
                // Ignore console encoding fallback
            }

            bool debug = false;
            bool diag = false;
            if (args != null) {
                for (int i = 0; i < args.Length; i++) {
                    if (string.Equals(args[i], "--debug", StringComparison.OrdinalIgnoreCase)) debug = true;
                    else if (string.Equals(args[i], "--diag", StringComparison.OrdinalIgnoreCase)) diag = true;
                }
            }

            if (diag) {
                RunDiagnostics(debug);
                return;
            }

            Stopwatch sw = Stopwatch.StartNew();
            List<string> errors = new List<string>();
            Dictionary<string, BatteryDeviceInfo> dedup = new Dictionary<string, BatteryDeviceInfo>(StringComparer.OrdinalIgnoreCase);

            try {
                BluetoothPnpContext btCtx = new BluetoothPnpContext();
                HidInventory hidInv = new HidInventory();

                // Pre-scan HID metadata once with bounded timeout
                RunWithTimeout("hid_inventory", 1500, delegate() {
                    hidInv.Scan();
                }, errors, debug);

                List<IBatteryProvider> providers = new List<IBatteryProvider>();
                providers.Add(new BluetoothPnpProvider(btCtx));
                providers.Add(new BleGattBatteryProvider(btCtx));
                providers.Add(new HidBatteryUsageProvider(hidInv));
                providers.Add(new LogitechHidppProvider(hidInv));
                providers.Add(new SteelSeriesHidProvider(hidInv));
                providers.Add(new HyperXHidProvider(hidInv));
                providers.Add(new CorsairHidProvider(hidInv));
                providers.Add(new RazerHidProvider(hidInv));

                for (int i = 0; i < providers.Count; i++) {
                    IBatteryProvider provider = providers[i];
                    object foundLock = new object();
                    List<BatteryDeviceInfo> found = null;
                    bool completed = RunWithTimeout(provider.Name, provider.TimeoutMs, delegate() {
                        List<BatteryDeviceInfo> queryRes = provider.Query();
                        lock (foundLock) {
                            found = queryRes;
                        }
                    }, errors, debug);

                    List<BatteryDeviceInfo> safeFound = null;
                    if (completed) {
                        lock (foundLock) {
                            safeFound = found;
                        }
                    }

                    if (safeFound != null) {
                        for (int j = 0; j < safeFound.Count; j++) {
                            BatteryDeviceInfo item = safeFound[j];
                            if (item == null || string.IsNullOrEmpty(item.DeviceId)) continue;
                            if (item.BatteryLevel < 0) item.BatteryLevel = 0;
                            if (item.BatteryLevel > 100) item.BatteryLevel = 100;
                            if (string.IsNullOrEmpty(item.Name)) item.Name = "Wireless Device";
                            if (string.IsNullOrEmpty(item.Type)) item.Type = "other";

                            BatteryDeviceInfo existing;
                            if (!dedup.TryGetValue(item.DeviceId, out existing)) {
                                dedup[item.DeviceId] = item;
                            } else {
                                // Prefer fresher BLE GATT level if PnP had generic name, keeping richer metadata
                                if (existing.Provider == "bluetooth_pnp" && item.Provider == "ble_gatt") {
                                    existing.BatteryLevel = item.BatteryLevel;
                                } else if (existing.Provider == "hid_battery" && item.Provider != "hid_battery") {
                                    dedup[item.DeviceId] = item;
                                }
                            }
                        }
                    }
                }
            } catch (Exception ex) {
                errors.Add("fatal: " + ex.Message);
            }

            sw.Stop();
            List<BatteryDeviceInfo> finalDevices = new List<BatteryDeviceInfo>(dedup.Values);
            finalDevices.Sort(delegate(BatteryDeviceInfo a, BatteryDeviceInfo b) {
                return string.Compare(a.Name, b.Name, StringComparison.OrdinalIgnoreCase);
            });

            Console.WriteLine(JsonHelper.SerializeResult(finalDevices, sw.ElapsedMilliseconds, errors));
        }

        private static void RunDiagnostics(bool debug) {
            Stopwatch sw = Stopwatch.StartNew();
            List<string> errors = new List<string>();
            BluetoothPnpContext btCtx = new BluetoothPnpContext();
            HidInventory hidInv = new HidInventory();

            try {
                RunWithTimeout("pnp_diag", 1500, delegate() {
                    btCtx.ScanDiagnostics();
                }, errors, debug);

                RunWithTimeout("hid_diag", 1500, delegate() {
                    hidInv.ScanDiagnostics();
                }, errors, debug);
            } catch (Exception ex) {
                errors.Add("fatal: " + ex.Message);
            }

            List<DiagPnpCandidate> pnpSnapshot = btCtx.GetDiagCandidatesSnapshot();
            pnpSnapshot.Sort(delegate(DiagPnpCandidate a, DiagPnpCandidate b) {
                int cmp = string.Compare(a.Name, b.Name, StringComparison.OrdinalIgnoreCase);
                if (cmp != 0) return cmp;
                return string.Compare(a.ClassName, b.ClassName, StringComparison.OrdinalIgnoreCase);
            });

            int skippedCount;
            List<DiagHidInterface> hidSnapshot = hidInv.GetDiagInterfacesSnapshot(out skippedCount);
            hidSnapshot.Sort(delegate(DiagHidInterface a, DiagHidInterface b) {
                int cmp = a.VendorId.CompareTo(b.VendorId);
                if (cmp != 0) return cmp;
                cmp = a.ProductId.CompareTo(b.ProductId);
                if (cmp != 0) return cmp;
                cmp = a.UsagePage.CompareTo(b.UsagePage);
                if (cmp != 0) return cmp;
                return a.Usage.CompareTo(b.Usage);
            });

            sw.Stop();
            Console.WriteLine(JsonHelper.SerializeDiagResult(
                pnpSnapshot,
                hidSnapshot,
                skippedCount,
                sw.ElapsedMilliseconds,
                errors));
        }

        private static bool RunWithTimeout(string name, int timeoutMs, ThreadStart action, List<string> errors, bool debug) {
            object stateLock = new object();
            Exception caught = null;
            Thread t = new Thread(delegate() {
                try {
                    action();
                } catch (Exception ex) {
                    lock (stateLock) {
                        caught = ex;
                    }
                }
            });
            t.IsBackground = true;
            t.Start();
            bool finished = t.Join(timeoutMs);
            if (!finished) {
                errors.Add(name + ": timeout after " + timeoutMs + "ms");
                return false;
            }
            Exception localCaught;
            lock (stateLock) {
                localCaught = caught;
            }
            if (localCaught != null && debug) {
                errors.Add(name + ": " + localCaught.Message);
            }
            return true;
        }
    }
}

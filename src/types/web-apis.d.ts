export {};

declare global {
  interface NDEFRecordInit {
    recordType: string;
    mediaType?: string;
    id?: string;
    data?: BufferSource | string;
    encoding?: string;
    lang?: string;
  }

  interface NDEFMessageInit {
    records: NDEFRecordInit[];
  }

  interface NDEFRecord {
    readonly recordType: string;
    readonly mediaType?: string;
    readonly id?: string;
    readonly data?: DataView;
    readonly encoding?: string;
    readonly lang?: string;
    toRecords?(): NDEFRecord[];
  }

  interface NDEFMessage {
    readonly records: readonly NDEFRecord[];
  }

  interface NDEFReadingEvent extends Event {
    readonly serialNumber: string;
    readonly message: NDEFMessage;
  }

  interface NDEFScanOptions {
    signal?: AbortSignal;
  }

  interface NDEFWriteOptions {
    overwrite?: boolean;
    signal?: AbortSignal;
  }

  class NDEFReader extends EventTarget {
    constructor();
    onreading: ((this: NDEFReader, ev: NDEFReadingEvent) => void) | null;
    onreadingerror: ((this: NDEFReader, ev: Event) => void) | null;
    scan(options?: NDEFScanOptions): Promise<void>;
    write(message: string | NDEFMessageInit, options?: NDEFWriteOptions): Promise<void>;
    makeReadOnly?(options?: NDEFScanOptions): Promise<void>;
  }

  interface USBEndpoint {
    readonly endpointNumber: number;
    readonly direction: "in" | "out";
    readonly type: "bulk" | "interrupt" | "isochronous";
    readonly packetSize: number;
  }

  interface USBAlternateInterface {
    readonly alternateSetting: number;
    readonly interfaceClass: number;
    readonly interfaceSubclass: number;
    readonly interfaceProtocol: number;
    readonly endpoints: readonly USBEndpoint[];
  }

  interface USBInterface {
    readonly interfaceNumber: number;
    readonly claimed: boolean;
    readonly alternates: readonly USBAlternateInterface[];
  }

  interface USBConfiguration {
    readonly configurationValue: number;
    readonly interfaces: readonly USBInterface[];
  }

  interface USBOutTransferResult {
    readonly bytesWritten: number;
    readonly status: "ok" | "stall" | "babble";
  }

  interface USBInTransferResult {
    readonly data?: DataView;
    readonly status: "ok" | "stall" | "babble";
  }

  interface USBDevice {
    readonly vendorId: number;
    readonly productId: number;
    readonly productName?: string;
    readonly manufacturerName?: string;
    readonly serialNumber?: string;
    readonly configuration: USBConfiguration | null;
    readonly opened: boolean;
    open(): Promise<void>;
    close(): Promise<void>;
    selectConfiguration(configurationValue: number): Promise<void>;
    claimInterface(interfaceNumber: number): Promise<void>;
    releaseInterface(interfaceNumber: number): Promise<void>;
    transferOut(endpointNumber: number, data: BufferSource): Promise<USBOutTransferResult>;
    transferIn(endpointNumber: number, length: number): Promise<USBInTransferResult>;
  }

  interface USBDeviceFilter {
    vendorId?: number;
    productId?: number;
    classCode?: number;
  }

  interface USB {
    getDevices(): Promise<USBDevice[]>;
    requestDevice(options: { filters: USBDeviceFilter[] }): Promise<USBDevice>;
  }

  interface SerialPortInfo {
    usbVendorId?: number;
    usbProductId?: number;
  }

  interface SerialOptions {
    baudRate: number;
    dataBits?: 7 | 8;
    stopBits?: 1 | 2;
    parity?: "none" | "even" | "odd";
  }

  interface SerialPort {
    readonly readable: ReadableStream<Uint8Array> | null;
    readonly writable: WritableStream<Uint8Array> | null;
    getInfo(): SerialPortInfo;
    open(options: SerialOptions): Promise<void>;
    close(): Promise<void>;
  }

  interface Serial {
    getPorts(): Promise<SerialPort[]>;
    requestPort(options?: { filters?: Array<{ usbVendorId?: number; usbProductId?: number }> }): Promise<SerialPort>;
  }

  interface Navigator {
    readonly usb?: USB;
    readonly serial?: Serial;
  }

  interface Window {
    NDEFReader?: typeof NDEFReader;
  }
}

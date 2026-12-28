export type ShiftReportShift = "day" | "night";

export type ShiftReportSlot = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10;

export type ShiftReportPhoto = {
  contentType: string;
  bytes: Buffer;
};

export type ShiftReportNumbers = {
  mileageStart: number;
  mileageEnd: number;
  cashless: number;
  cash: number;
  discount: number;
  tip: number;
  wash: number;
  lineTime: number;
  cashStart: number;
  cashEnd: number;
  fuel: number;
  cashTips: number | null;
  shiftTotal: number;
};

export type ShiftReportDriver = {
  name: string;
  image: string | null;
};

export type ShiftReportRecord = ShiftReportNumbers & {
  id: string;
  carId: string;
  date: string;
  shift: ShiftReportShift;
  createdByUserId: string | null;
  driver: ShiftReportDriver;
};

export type ShiftReportDraft = ShiftReportNumbers & {
  carId: string;
  date: string;
  shift: ShiftReportShift;
  photos: ShiftReportPhoto[];
  driver: ShiftReportDriver & { id: string };
};

export type ShiftReportUpdate = ShiftReportNumbers & {
  photos: ShiftReportPhoto[];
};

export type ShiftReportStore = {
  create: (taxiParkId: string, draft: ShiftReportDraft) => Promise<ShiftReportRecord | "conflict">;
  update: (
    taxiParkId: string,
    reportId: string,
    patch: ShiftReportUpdate,
  ) => Promise<ShiftReportRecord | null>;
  remove: (taxiParkId: string, reportId: string) => Promise<boolean>;
  list: (taxiParkId: string, carId: string) => Promise<ShiftReportRecord[]>;
  readById: (taxiParkId: string, reportId: string) => Promise<ShiftReportRecord | null>;
  read: (
    taxiParkId: string,
    carId: string,
    date: string,
    shift: ShiftReportShift,
  ) => Promise<ShiftReportRecord | null>;
  readPhoto: (
    taxiParkId: string,
    reportId: string,
    slot: ShiftReportSlot,
  ) => Promise<ShiftReportPhoto | "missing">;
};

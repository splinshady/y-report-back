export type ScheduleShift = "day" | "night";

export type ScheduleRequestStatus = "requested" | "approved" | "rejected";

export type ScheduleActor = {
  id: string;
  name: string;
};

export type ScheduleDay = {
  date: string;
  shift: ScheduleShift;
};

export type ScheduleRequestRecord = {
  id: string;
  taxiParkId: string;
  carId: string;
  status: ScheduleRequestStatus;
  createdBy: ScheduleActor;
  approvedBy: ScheduleActor | null;
  rejectedBy: ScheduleActor | null;
  days: ScheduleDay[];
  hasReport: boolean;
};

export type ScheduleStore = {
  list: (taxiParkId: string, carId: string) => Promise<ScheduleRequestRecord[]>;
  create: (
    taxiParkId: string,
    carId: string,
    actor: ScheduleActor,
    days: ScheduleDay[],
  ) => Promise<ScheduleRequestRecord | "conflict">;
  update: (
    taxiParkId: string,
    actor: ScheduleActor,
    role: "owner" | "worker",
    requestId: string,
    days: ScheduleDay[],
  ) => Promise<ScheduleRequestRecord | "missing" | "none" | "conflict" | "forbidden">;
  approve: (
    taxiParkId: string,
    actor: ScheduleActor,
    requestId: string,
  ) => Promise<ScheduleRequestRecord | "missing" | "none">;
  reject: (
    taxiParkId: string,
    actor: ScheduleActor,
    requestId: string,
  ) => Promise<ScheduleRequestRecord | "missing" | "none">;
  remove: (taxiParkId: string, requestId: string) => Promise<"missing" | "deleted" | "conflict">;
};

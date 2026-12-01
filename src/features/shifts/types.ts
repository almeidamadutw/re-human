export type Shift = {
  id: string;
  employeeId: string;
  date: string;
  startsAt: string;
  endsAt: string;
  breakStartsAt: string | null;
  breakEndsAt: string | null;
  updatedAt: string;
};

export type ShiftMember = {
  id: string;
  fullName: string;
  active: boolean;
};

export type ShiftValues = Omit<Shift, "id" | "updatedAt">;

export type ShiftActionState = {
  status: "idle" | "success" | "error";
  message: string;
};

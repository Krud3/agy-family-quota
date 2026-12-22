// The views cut months in this zone (private.family_time_zone), and none of them says which is current.
const FAMILY_TIME_ZONE = "America/Bogota";

const familyDay = new Intl.DateTimeFormat("en-CA", {
  timeZone: FAMILY_TIME_ZONE,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

export function isUnderWay(month: string) {
  return familyDay.format(new Date()).slice(0, 7) === month.slice(0, 7);
}

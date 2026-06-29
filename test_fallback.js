const stops = [{ id: "stop1", busId: "bus1", busNumber: "TN29AS5047" }];
const assignments = [{ stopId: "stop1", busId: "bus1" }];
const buses = [{ id: "bus1", busNumber: "TN29AS5047" }];

const getBusNumber = (stopId, fallbackVanNumber) => {
  if (fallbackVanNumber) return fallbackVanNumber;

  const stop = stops.find(s => s.id === stopId);
  if (!stop) return "—";
  
  const assignment = assignments.find(a => a.stopId === stopId);
  if (assignment) {
    const bus = buses.find(b => b.id === assignment.busId);
    if (bus) return bus.busNumber;
  }

  return "—";
};

console.log("With fallback:", getBusNumber("stop1", "TN29DW7992"));
console.log("Without fallback:", getBusNumber("stop1"));

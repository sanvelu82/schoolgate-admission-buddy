import fs from 'fs';

let code = fs.readFileSync('src/pages/Students.tsx', 'utf8');

// 1. Imports
code = code.replace(
  /import \{ fetchStops \} from "@\/lib\/transportService";/,
  \`import { subscribeStops, subscribeBuses, subscribeBusStopAssignments, type BusStop, type Bus, type BusStopAssignment } from "@/lib/transportService";\`
);

// 2. State
code = code.replace(
  /const \[stopNameById, setStopNameById\] = useState<Record<string, string>>\(\{\}\);/,
  \`const [stops, setStops] = useState<BusStop[]>([]);
  const [buses, setBuses] = useState<Bus[]>([]);
  const [assignments, setAssignments] = useState<BusStopAssignment[]>([]);\`
);

// 3. useEffect
code = code.replace(
  /useEffect\(\(\) => \{\n\s*fetchStops\(\)[\s\S]*?\}\, \[\]\);/,
  \`useEffect(() => {
    const unsubStops = subscribeStops(setStops);
    const unsubBuses = subscribeBuses(setBuses);
    const unsubAssignments = subscribeBusStopAssignments(setAssignments);
    return () => {
      unsubStops();
      unsubBuses();
      unsubAssignments();
    };
  }, []);

  const getStopName = (stopId: string) => {
    if (!stopId) return "—";
    return stops.find(s => s.id === stopId)?.name || stopId;
  };

  const getBusNumber = (stopId: string, fallbackVanNumber?: string) => {
    const stop = stops.find(s => s.id === stopId);
    if (!stop) return fallbackVanNumber || "—";
    
    // First, check bus_stop_assignments
    const assignment = assignments.find(a => a.stopId === stopId);
    if (assignment) {
      const bus = buses.find(b => b.id === assignment.busId);
      if (bus) return bus.busNumber;
    }

    // Fallback to legacy stop.busId
    return buses.find(b => b.id === stop.busId)?.busNumber || stop.busNumber || fallbackVanNumber || "—";
  };\`
);

// 4. filter
code = code.replace(
  /\(stopNameById\[s\.stopId\] \?\? ""\)\.toLowerCase\(\)\.includes\(q\) \|\|/,
  \`getStopName(s.stopId).toLowerCase().includes(q) ||\`
);
code = code.replace(
  /\(s\.busNumber \?\? ""\)\.toLowerCase\(\)\.includes\(q\)/,
  \`getBusNumber(s.stopId, s.busNumber).toLowerCase().includes(q)\`
);

// 5. CSV export
code = code.replace(
  /s\.vanNumber \|\| ""/,
  \`getBusNumber(s.stopId, s.vanNumber)\`
);

// 6. render
code = code.replace(
  /<div className="font-semibold text-slate-700">\{stopNameById\[s\.stopId\] \|\| s\.stopId \|\| "—"\}<\/div>/,
  \`<div className="font-semibold text-slate-700">{getStopName(s.stopId)}</div>\`
);
code = code.replace(
  /<div className="text-slate-400 mt-0\.5">Bus: \{s\.busNumber \|\| "—"\}<\/div>/,
  \`<div className="text-slate-400 mt-0.5">Bus: {getBusNumber(s.stopId, s.busNumber)}</div>\`
);

fs.writeFileSync('src/pages/Students.tsx', code);
console.log("Students.tsx patched!");

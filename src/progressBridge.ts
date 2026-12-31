// Passes the 3D loader's progress on to the menu. Imported by the parts that load models.
import { useProgress } from "@react-three/drei";
import { setLoading } from "./loadingState";

// Loaders report while components render, so hand the news on afterwards.
useProgress.subscribe(({ active, progress }) => queueMicrotask(() => setLoading(active, progress)));

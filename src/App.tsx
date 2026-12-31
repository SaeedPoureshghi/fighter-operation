import { useCallback, useEffect, useRef, useState } from "react";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { KeyboardControls, useProgress } from "@react-three/drei";
import "./progressBridge";
import FighterController from "./FighterController";
import ReturnGuideLayer from "./ReturnGuideLayer";
import WorldMap, { DronePose } from "./WorldMap";
import InfiniteWorld from "./InfiniteWorld";
import SkyDome from "./SkyDome";
import WeaponSystem from "./WeaponSystem";
import CombatHud from "./CombatHud";
import SoundControls from "./SoundControls";
import RadioComms from "./RadioComms";
import AerialController from "./AerialController";
import Convoys from "./ConvoyLayer";
import ThermalView from "./ThermalView";
import ViewModeHud from "./ViewModeHud";
import AirDefenseLayer from "./AirDefenseLayer";
import ThreatHud from "./ThreatHud";
import RocketLockHud from "./RocketLockHud";
import { isAerial, setViewMode, useViewMode } from "./viewMode";
import { inCombat, isMapOpen, setMapOpen, useGamePhase, useMapOpen, usePaused, useTakeoffStage } from "./gamePhase";
import { RUNWAY_START } from "./airbaseLayout";
import TakeoffHud from "./TakeoffHud";
import { FIGHTER_NEAR } from "./fighterFrame";
import { DEBUG_START } from "./missionConfig";
import { approachPoint } from "./landing";
import { HELIBASE, ZONE } from "./roads";
import MissionLayer from "./MissionLayer";
import SiteLayer from "./SiteLayer";
import BoatLayer from "./BoatLayer";
import BanditLayer from "./BanditLayer";
import Sun from "./Sun";
import MissionHud from "./MissionHud";
import PauseMenu from "./PauseMenu";
import TouchControls from "./TouchControls";
import { IS_TOUCH } from "./touch";
import "./Mobile.css";
import MissionResult from "./MissionResult";
import { holdAudio } from "./soundEffects";
import { combatState } from "./combatState";
import { TRAINING_SPAWN } from "./spawn";
import FullMap from "./FullMap";
import Training from "./Training";
import ControlsPanel from "./ControlsPanel";
import "./Training.css";

// Freezes the simulation while the map is open.
const PauseLoop = ({ paused }: { paused: boolean }) => {
  const { setFrameloop, clock } = useThree();
  useEffect(() => {
    if (!paused) return;
    const elapsed = clock.elapsedTime;
    setFrameloop("never");
    const pausedAt = performance.now();
    return () => {
      setFrameloop("always");
      clock.elapsedTime = elapsed;
      combatState.rocketReadyAt += performance.now() - pausedAt;
    };
  }, [paused, setFrameloop, clock]);
  return null;
};
import { soldierHeat } from "./soldierAnimation";

const SetupCamera = () => {
  const { camera, scene } = useThree();

  useEffect(() => {
    camera.near = isAerial() ? 500 : FIGHTER_NEAR;
    // Far enough to reach the distant mountain ranges.
    camera.far = 90000;
    camera.layers.enableAll();
    scene.add(camera);
    camera.updateProjectionMatrix();

    return () => {
      scene.remove(camera);
    };
  }, [camera, scene]);

  return null;
};

// Reports ready once models have loaded and a few frames have rendered.
const ReadySignal = ({ onReady }: { onReady: () => void }) => {
  const frames = useRef(0);

  useFrame(() => {
    if (frames.current > 10) return;
    if (useProgress.getState().active) {
      frames.current = 0;
      return;
    }
    frames.current++;
    if (frames.current > 10) onReady();
  });

  return null;
};

interface Props {
  onReady: () => void;
  started: boolean;
}

function App(props: Props) {
  const [isCanvasLoaded, setIsCanvasLoaded] = useState(false);
  const poseRef = useRef<DronePose>({
    ...(DEBUG_START === "returning"
      ? { ...approachPoint(-1, 4500), y: 320, yaw: Math.PI }
      : DEBUG_START === "hunt"
        ? { x: HELIBASE.x - 5000, y: 320, z: HELIBASE.z, yaw: Math.PI / 2 }
        : DEBUG_START
        ? { x: ZONE.x, y: 320, z: ZONE.z - 3200, yaw: 0 }
        : inCombat()
          ? RUNWAY_START
          : TRAINING_SPAWN),
  });
  const mapOpen = useMapOpen();
  const paused = usePaused();
  const { started } = props;

  useEffect(() => {
    if (!started) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.code === "Tab") {
        e.preventDefault();
        e.stopPropagation();
        if (!e.repeat) setMapOpen(!isMapOpen());
      } else if (isMapOpen()) {
        // Keep map controls away from the game.
        e.stopPropagation();
        if (e.code === "Escape") {
          e.stopImmediatePropagation();
          setMapOpen(false);
        }
        if (e.code === "Space" || e.code.startsWith("Arrow")) e.preventDefault();
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => {
      window.removeEventListener("keydown", onKey, true);
      setMapOpen(false);
    };
  }, [started]);

  useEffect(() => {
    if (!paused) return;
    holdAudio(true);
    return () => holdAudio(false);
  }, [paused]);
  const aerial = useViewMode() === "aerial";
  const phase = useGamePhase();
  const combat = phase === "combat";
  const stage = useTakeoffStage();
  const airborne = stage === "airborne";
  const departed = stage !== "ready" && stage !== "rolling";
  // The fight starts in the fighter, on the airbase runway.
  const resetPose = useCallback(() => {
    poseRef.current = { ...RUNWAY_START };
    setViewMode("chase");
  }, []);
  useEffect(() => {
    if (inCombat()) setViewMode("chase");
  }, []);
  soldierHeat.value = aerial ? 1 : 0;

  return (
    <>
      <Canvas shadows={!IS_TOUCH} onCreated={() => setIsCanvasLoaded(true)} dpr={IS_TOUCH ? [1, 1.25] : 1} gl={IS_TOUCH ? { antialias: false, powerPreference: "high-performance" } : undefined}>
        <KeyboardControls
          map={[
            { name: "forward", keys: ["ArrowUp", "KeyW"] },
            { name: "backward", keys: ["ArrowDown", "KeyS"] },
            { name: "left", keys: ["ArrowLeft"] },
            { name: "right", keys: ["ArrowRight"] },
            { name: "up", keys: ["ShiftRight", "KeyR"] },
            { name: "down", keys: ["ShiftLeft", "ControlLeft", "KeyF"] },
            // Q and E roll the fighter, so they only pan in the drone view.
            { name: "rotateLeft", keys: ["KeyQ"] },
            { name: "rotateRight", keys: ["KeyE"] },
          ]}
        >
          {aerial ? (
            <AerialController key={phase} poseRef={poseRef} />
          ) : (
            <>
              <SkyDome />
              <FighterController
                key={phase}
                poseRef={poseRef}
              />
              <fogExp2 attach="fog" args={["#d6c6ac", 0.00012]} />
            </>
          )}
          <InfiniteWorld poseRef={poseRef} aerial={aerial} />
          <Convoys poseRef={poseRef} thermal={aerial} />
          <AirDefenseLayer poseRef={poseRef} armed={!aerial && props.started && airborne} />
          {!aerial && props.started && airborne && <ReturnGuideLayer poseRef={poseRef} />}
          <WeaponSystem />
          {props.started && combat && <MissionLayer poseRef={poseRef} />}
          {props.started && combat && <BanditLayer poseRef={poseRef} />}
          {props.started && combat && <BoatLayer poseRef={poseRef} />}
          {props.started && combat && <SiteLayer />}
          <SetupCamera />
          <PauseLoop paused={paused} />
          <ReadySignal onReady={props.onReady} />
          <Sun intensity={aerial ? 1.4 : 1.2} shadows={!aerial && !IS_TOUCH} />
          <ambientLight color={aerial ? "#ffffff" : "#d8e2f2"} intensity={aerial ? 1.6 : 0.62} />
          {aerial && <ThermalView />}
        </KeyboardControls>
      </Canvas>
      {isCanvasLoaded && <ViewModeHud />}
      {isCanvasLoaded && <WorldMap poseRef={poseRef} openable={started} />}
      {isCanvasLoaded && mapOpen && <FullMap poseRef={poseRef} />}
      {isCanvasLoaded && <RocketLockHud />}
      {isCanvasLoaded && <CombatHud />}
      {isCanvasLoaded && !aerial && <ThreatHud />}
      {isCanvasLoaded && <SoundControls menu={started} />}
      {isCanvasLoaded && props.started && (IS_TOUCH ? <TouchControls /> : <ControlsPanel />)}
      {isCanvasLoaded && props.started && !combat && <Training onFight={resetPose} />}
      {isCanvasLoaded && props.started && combat && <TakeoffHud />}
      {isCanvasLoaded && props.started && combat && <MissionHud />}
      {isCanvasLoaded && props.started && combat && <MissionResult />}
      {isCanvasLoaded && props.started && combat && departed && <RadioComms />}
      {isCanvasLoaded && started && <PauseMenu />}
    </>
  );
}

export default App;

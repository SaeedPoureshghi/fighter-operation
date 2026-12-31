import { Suspense, lazy, useCallback, useState } from "react";
import SplashScreen from "./SplashScreen";

// The game is split off so the menu can show first. It starts downloading straight away.
const appModule = import("./App");
const App = lazy(() => appModule);

const Home = () => {
  const [isReady, setIsReady] = useState(false);
  const [showSplash, setShowSplash] = useState(true);
  const handleReady = useCallback(() => setIsReady(true), []);
  const hideSplash = useCallback(() => setShowSplash(false), []);

  return (
    <>
      <Suspense fallback={null}>
        <App onReady={handleReady} started={!showSplash} />
      </Suspense>
      {showSplash && <SplashScreen ready={isReady} onDone={hideSplash} />}
    </>
  );
};

export default Home;

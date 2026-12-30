import { useCallback, useState } from "react";
import App from "./App";
import SplashScreen from "./SplashScreen";

const Home = () => {
  const [isReady, setIsReady] = useState(false);
  const [showSplash, setShowSplash] = useState(true);
  const handleReady = useCallback(() => setIsReady(true), []);
  const hideSplash = useCallback(() => setShowSplash(false), []);

  return (
    <>
      <App onReady={handleReady} started={!showSplash} />
      {showSplash && <SplashScreen ready={isReady} onDone={hideSplash} />}
    </>
  );
};

export default Home;

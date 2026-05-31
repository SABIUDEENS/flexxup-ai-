import { Switch, Route, Router as WouterRouter, Redirect } from "wouter";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Toaster } from "@/components/ui/toaster";
import { TooltipProvider } from "@/components/ui/tooltip";
import { useEffect } from "react";
import NotFound from "@/pages/not-found";
import { useGetUserProfile } from "@workspace/api-client-react";

import OnboardingPage from "./pages/onboarding";
import HomePage from "./pages/home";
import WorkoutPage from "./pages/workout";
import TrackerPage from "./pages/tracker";
import HistoryPage from "./pages/history";
import ProgressPage from "./pages/progress";
import DietPage from "./pages/diet";
import ChatPage from "./pages/chat";
import ProfilePage from "./pages/profile";
import NutritionPage from "./pages/nutrition";
import BodyScanPage from "./pages/body-scan";

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: false,
      refetchOnWindowFocus: false,
    },
  },
});

function ProtectedRoute({ component: Component }: { component: React.ComponentType }) {
  const { data: profile, isLoading } = useGetUserProfile();
  if (isLoading) {
    return (
      <div className="min-h-screen bg-black flex items-center justify-center">
        <div className="w-8 h-8 border-4 border-primary border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }
  if (!profile) return <Redirect to="/onboarding" />;
  return <Component />;
}

function Root() {
  const { data: profile, isLoading } = useGetUserProfile();
  if (isLoading) {
    return (
      <div className="min-h-screen bg-black flex items-center justify-center">
        <div className="w-8 h-8 border-4 border-primary border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }
  return <Redirect to={profile ? "/home" : "/onboarding"} />;
}

function Router() {
  return (
    <Switch>
      <Route path="/" component={Root} />
      <Route path="/onboarding" component={OnboardingPage} />
      <Route path="/home"><ProtectedRoute component={HomePage} /></Route>
      <Route path="/workout"><ProtectedRoute component={WorkoutPage} /></Route>
      <Route path="/tracker"><ProtectedRoute component={TrackerPage} /></Route>
      <Route path="/history"><ProtectedRoute component={HistoryPage} /></Route>
      <Route path="/progress"><ProtectedRoute component={ProgressPage} /></Route>
      <Route path="/diet"><ProtectedRoute component={DietPage} /></Route>
      <Route path="/nutrition"><ProtectedRoute component={NutritionPage} /></Route>
      <Route path="/profile"><ProtectedRoute component={ProfilePage} /></Route>
      <Route path="/chat"><ProtectedRoute component={ChatPage} /></Route>
      <Route path="/body-scan"><ProtectedRoute component={BodyScanPage} /></Route>
      <Route component={NotFound} />
    </Switch>
  );
}

function App() {
  useEffect(() => {
    document.documentElement.classList.add("dark");
  }, []);

  return (
    <QueryClientProvider client={queryClient}>
      <TooltipProvider>
        <WouterRouter base={import.meta.env.BASE_URL.replace(/\/$/, "")}>
          <Router />
        </WouterRouter>
        <Toaster />
      </TooltipProvider>
    </QueryClientProvider>
  );
}

export default App;

import { Switch, Route, useLocation } from "wouter";
import { useEffect } from "react";
import { queryClient } from "./lib/queryClient";
import { QueryClientProvider } from "@tanstack/react-query";
import { Toaster } from "@/components/ui/toaster";
import { TooltipProvider } from "@/components/ui/tooltip";

import Home from "@/pages/Home";
import TeacherProfile from "@/pages/TeacherProfile";
import AuthPage from "@/pages/AuthPage";
import AdminDashboard from "@/pages/AdminDashboard";
import Favorites from "@/pages/Favorites";
import About from "@/pages/About";
import PrivacyPolicy from "@/pages/PrivacyPolicy";
import TermsOfService from "@/pages/TermsOfService";
import Leaderboard from "@/pages/Leaderboard";
import ExamRoutine from "@/pages/ExamRoutine";
import AdvisingPlanner from "@/pages/AdvisingPlanner";
import NotFound from "@/pages/not-found";
import { KittyAI } from "@/components/KittyAI";
import { useAuth } from "@/hooks/use-auth";

function ScrollToTop() {
  const [location] = useLocation();
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [location]);
  return null;
}

function AdvisingPlannerAccess() {
  const { user } = useAuth();

  if (user?.role !== "admin") {
    return (
      <div className="min-h-screen flex items-center justify-center px-4">
        <div className="text-center max-w-md">
          <div className="text-6xl mb-6">🚀</div>
          <h1 className="text-3xl font-bold mb-3">
            Coming Soon!
          </h1>
          <p className="text-muted-foreground text-base">
            We're working on something exciting.
            The Advising Planner will be available to everyone soon.
            Stay tuned!
          </p>
        </div>
      </div>
    );
  }

  return <AdvisingPlanner />;
}

function Router() {
  return (
    <>
      <ScrollToTop />
      <Switch>
        <Route path="/" component={Home} />
        <Route path="/teacher/:id" component={TeacherProfile} />
        <Route path="/auth" component={AuthPage} />
        <Route path="/admin" component={AdminDashboard} />
        <Route path="/favorites" component={Favorites} />
        <Route path="/about" component={About} />
        <Route path="/privacy" component={PrivacyPolicy} />
        <Route path="/terms" component={TermsOfService} />
        <Route path="/leaderboard" component={Leaderboard} />
        <Route path="/routine" component={ExamRoutine} />
        <Route path="/advising-planner" component={AdvisingPlannerAccess} />
        <Route component={NotFound} />
      </Switch>
    </>
  );
}

function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <TooltipProvider>
        <Toaster />
        <Router />
        <KittyAI />
      </TooltipProvider>
    </QueryClientProvider>
  );
}

export default App;

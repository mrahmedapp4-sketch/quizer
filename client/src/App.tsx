import { lazy, Suspense } from "react";
import { Switch, Route } from "wouter";
import { queryClient } from "./lib/queryClient";
import { QueryClientProvider } from "@tanstack/react-query";
import { Toaster } from "@/components/ui/toaster";
import { TooltipProvider } from "@/components/ui/tooltip";
import { AnimatedBackground } from "@/components/AnimatedBackground";

// Each page is its own chunk: a student's phone downloads and parses only the
// student pages, never the (much larger) teacher/host dashboards.
const NotFound = lazy(() => import("@/pages/not-found"));
const Landing = lazy(() => import("@/pages/Landing"));
const TeacherLogin = lazy(() => import("@/pages/teacher/Login"));
const TeacherDashboard = lazy(() => import("@/pages/teacher/Dashboard"));
const HostLogin = lazy(() => import("@/pages/host/Login"));
const HostDashboard = lazy(() => import("@/pages/host/Dashboard"));
const StudentJoin = lazy(() => import("@/pages/student/Join"));
const StudentDashboard = lazy(() => import("@/pages/student/Dashboard"));
const Leaderboard = lazy(() => import("@/pages/Leaderboard"));

function Router() {
  return (
    <Suspense fallback={<AnimatedBackground />}>
    <Switch>
      <Route path="/" component={Landing} />
      
      {/* Teacher Routes */}
      <Route path="/teacher/login" component={TeacherLogin} />
      <Route path="/teacher/dashboard" component={TeacherDashboard} />
      
      {/* Host Routes */}
      <Route path="/host/login" component={HostLogin} />
      <Route path="/host/dashboard" component={HostDashboard} />
      
      {/* Student Routes */}
      <Route path="/student/join" component={StudentJoin} />
      <Route path="/student/dashboard" component={StudentDashboard} />
      <Route path="/leaderboard" component={Leaderboard} />
      
      <Route component={NotFound} />
    </Switch>
    </Suspense>
  );
}

function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <TooltipProvider>
        <div className="relative min-h-screen">
          <Router />
          {/* Pinned to the corner on desktop; on phones it would sit on top of
              buttons and lists, so there it flows after the page content. */}
          <footer className="px-4 pb-safe pt-2 text-center text-[10px] text-white/30 font-medium pointer-events-none md:fixed md:bottom-4 md:right-4 md:p-0 md:text-xs md:text-right md:z-[100]">
            Made by Ahmed Abdelwahab • The app will update automatically
          </footer>
        </div>
        <Toaster />
      </TooltipProvider>
    </QueryClientProvider>
  );
}

export default App;

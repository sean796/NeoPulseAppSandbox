import { logger } from "@/lib/logger";
import { TooltipProvider } from "@/ui";

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Navigate, Routes, Route, useParams, useSearchParams } from "react-router-dom";
import { ErrorBoundary } from "@/components/ErrorBoundary";
import { AuthProvider } from "@/contexts/AuthProvider";
import { ProtectedRoute } from "@/components/ProtectedRoute";
import Register from "./pages/Register";
import Index from "./pages/Index";
import Login from "./pages/Login";
import NotFound from "./pages/NotFound";
import { LegacyHashRedirect } from "@/components/LegacyHashRedirect";
import { MANAGER_TAB_ROUTES } from "@/lib/manager-tab-routes";

/** Tabs whose workspace owns deeper path segments (sections, runs, docs). */
const SUBPATH_TABS = new Set(["dashboard", "generator", "pulse-host", "api"]);

import HuddlePopupPage from "./pages/HuddlePopupPage";
import OrganicReportingSiteRedirect from "./pages/OrganicReportingSiteRedirect";
import WhiteLabelReportPage from "./pages/WhiteLabelReportPage";
import { ReportingOverviewHub } from "@/components/white-label-report/ReportingOverviewHub";
import HostingManagerPage from "./pages/manager/HostingManagerPage";
import CareerApplyPage from "./pages/CareerApplyPage";
import { isWhiteLabelCustomHost } from "@/lib/white-label-report/white-label-report-api";
import { WordPressSitesProvider } from "@/hooks/use-wordpress-sites";
import { SitesHydrate } from "@/components/integrations/SitesHydrate";
import { ActiveWordPressSiteProvider } from "@/contexts/ActiveWordPressSiteProvider";
import { TeamProvider } from "@/contexts/TeamProvider";
import { WordPressOptimizationProvider } from "@/contexts/WordPressOptimizationProvider";
import { AgentRunOptimizerScopeProvider } from "@/contexts/AgentRunOptimizerScopeProvider";

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: 1,
      refetchOnWindowFocus: false,
    },
  },
});

// Global error handler for unhandled promise rejections
if (typeof window !== 'undefined') {
  window.addEventListener('unhandledrejection', (event) => {
    logger.error('[Unhandled Promise Rejection]', event.reason);
    // Prevent default browser error handling
    event.preventDefault();
  });

  window.addEventListener('error', (event) => {
    logger.error('[Global Error]', event.error);
  });
}

const WHITE_LABEL_RESERVED = new Set([
  "login",
  "register",
  "apply",
  "huddle",
  "dashboard",
  "sites",
  "manager",
  "white-label",
  "reporting",
  "reporting-overview",
  "pulse-forge",
]);

function ReportingOverviewSharePage() {
  const [searchParams] = useSearchParams();
  const token = (searchParams.get("wlk") || "").trim();
  return (
    <div className="fixed inset-0 z-50 flex min-h-dvh flex-col overflow-hidden bg-black">
      <ReportingOverviewHub shareToken={token || "missing"} />
    </div>
  );
}

function WhiteLabelCustomHostClientRoute({ reserved }: { reserved: Set<string> }) {
  const { clientSlug } = useParams<{ clientSlug?: string }>();
  const slug = (clientSlug || "").trim().toLowerCase();
  if (!slug || reserved.has(slug)) {
    return (
      <div className="flex h-dvh max-h-dvh min-h-0 flex-1 flex-col overflow-hidden">
        <NotFound />
      </div>
    );
  }
  return (
    <div className="fixed inset-0 z-50 min-h-dvh overflow-auto">
      <WhiteLabelReportPage />
    </div>
  );
}

const App = () => {
  const customWhiteLabelHost =
    typeof window !== "undefined" && isWhiteLabelCustomHost(window.location.hostname);

  return (
    <ErrorBoundary>
      <QueryClientProvider client={queryClient}>
        <TooltipProvider>
          <WordPressSitesProvider>
            <SitesHydrate />
            <ActiveWordPressSiteProvider>
              <WordPressOptimizationProvider>
                <AgentRunOptimizerScopeProvider>
          {/* Single column fills #root so nested routes can use flex-1 + min-h-0 + overflow */}
          <div className="flex h-full min-h-0 w-full flex-col overflow-hidden">
            <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
              <BrowserRouter
                basename={import.meta.env.BASE_URL}
                future={{ v7_startTransition: true, v7_relativeSplatPath: true }}
              >
                <AuthProvider>
                  <TeamProvider>
                  <LegacyHashRedirect />
                  <ErrorBoundary>
                    <Routes>
                      <Route
                        path="/login"
                        element={
                          <div className="flex h-dvh max-h-dvh min-h-0 flex-1 flex-col overflow-hidden">
                            <Login />
                          </div>
                        }
                      />
                      <Route
                        path="/register"
                        element={
                          <div className="flex h-dvh max-h-dvh min-h-0 flex-1 flex-col overflow-hidden">
                            <Register />
                          </div>
                        }
                      />
                      <Route
                        path="/apply"
                        element={
                          <div className="flex h-dvh max-h-dvh min-h-0 flex-1 flex-col overflow-hidden">
                            <CareerApplyPage />
                          </div>
                        }
                      />
                      <Route
                        path="/huddle"
                        element={
                          <ProtectedRoute>
                            <div className="flex h-dvh max-h-dvh min-h-0 flex-1 flex-col overflow-hidden">
                              <HuddlePopupPage />
                            </div>
                          </ProtectedRoute>
                        }
                      />
                      <Route
                        path="/pulse-forge/*"
                        element={
                          <ProtectedRoute>
                            <Navigate to="/dashboard" replace />
                          </ProtectedRoute>
                        }
                      />
                      <Route
                        path="/sites/:siteId/organic/client-report"
                        element={<Navigate to="/organic-reporting" replace />}
                      />
                      <Route
                        path="/sites/:siteId/organic"
                        element={
                          <ProtectedRoute>
                            <OrganicReportingSiteRedirect />
                          </ProtectedRoute>
                        }
                      />
                      <Route
                        path="/manager/hosting"
                        element={
                          <ProtectedRoute>
                            <div className="flex h-dvh max-h-dvh min-h-0 flex-1 flex-col overflow-hidden">
                              <HostingManagerPage />
                            </div>
                          </ProtectedRoute>
                        }
                      />
                      <Route
                        path="/white-label"
                        element={
                          <div className="fixed inset-0 z-50 min-h-dvh overflow-auto">
                            <WhiteLabelReportPage forceAccounts />
                          </div>
                        }
                      />
                      <Route
                        path="/white-label/:clientSlug"
                        element={
                          <div className="fixed inset-0 z-50 min-h-dvh overflow-auto">
                            <WhiteLabelReportPage />
                          </div>
                        }
                      />
                      {/* Public reporting hub aliases (no login). */}
                      <Route
                        path="/reporting"
                        element={
                          <div className="fixed inset-0 z-50 min-h-dvh overflow-auto">
                            <WhiteLabelReportPage forceAccounts />
                          </div>
                        }
                      />
                      <Route
                        path="/reporting/:clientSlug"
                        element={
                          <div className="fixed inset-0 z-50 min-h-dvh overflow-auto">
                            <WhiteLabelReportPage />
                          </div>
                        }
                      />
                      <Route
                        path="/reporting-overview"
                        element={<ReportingOverviewSharePage />}
                      />
                      {customWhiteLabelHost ? (
                        <>
                          <Route
                            path="/"
                            element={
                              <div className="fixed inset-0 z-50 min-h-dvh overflow-auto">
                                <WhiteLabelReportPage forceAccounts />
                              </div>
                            }
                          />
                          <Route
                            path="/:clientSlug"
                            element={
                              <WhiteLabelCustomHostClientRoute reserved={WHITE_LABEL_RESERVED} />
                            }
                          />
                        </>
                      ) : (
                        <Route
                          path="/"
                          element={
                            <ProtectedRoute>
                              <div className="flex h-dvh max-h-dvh min-h-0 flex-1 flex-col overflow-hidden">
                                <Index />
                              </div>
                            </ProtectedRoute>
                          }
                        >
                          <Route index element={null} />
                          {MANAGER_TAB_ROUTES.map((tab) => (
                            <Route
                              key={tab.id}
                              path={SUBPATH_TABS.has(tab.id) ? `${tab.segment}/*` : tab.segment}
                              element={null}
                            />
                          ))}
                        </Route>
                      )}
                      {/* ADD ALL CUSTOM ROUTES ABOVE THE CATCH-ALL "*" ROUTE */}
                      <Route
                        path="*"
                        element={
                          <div className="flex h-dvh max-h-dvh min-h-0 flex-1 flex-col overflow-hidden">
                            <NotFound />
                          </div>
                        }
                      />
                    </Routes>
                  </ErrorBoundary>
                  </TeamProvider>
                </AuthProvider>
              </BrowserRouter>
            </div>
          </div>
                </AgentRunOptimizerScopeProvider>
              </WordPressOptimizationProvider>
            </ActiveWordPressSiteProvider>
          </WordPressSitesProvider>
        </TooltipProvider>
      </QueryClientProvider>
    </ErrorBoundary>
  );
};

export default App;

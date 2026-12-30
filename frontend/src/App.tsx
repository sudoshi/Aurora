import { lazy, Suspense } from "react";
import { BrowserRouter, Link, Routes, Route } from "react-router-dom";
import { QueryClientProvider } from "@tanstack/react-query";
import { ReactQueryDevtools } from "@tanstack/react-query-devtools";
import { queryClient } from "@/lib/query-client";
import { ErrorBoundary } from "@/components/ErrorBoundary";
import LoginPage from "@/features/auth/pages/LoginPage";
import OidcCallbackPage from "@/features/auth/pages/OidcCallbackPage";
import RegisterPage from "@/features/auth/pages/RegisterPage";
import PrivateRoute from "@/components/ui/PrivateRoute";
import AdministrationRoute from "@/components/ui/AdministrationRoute";
import { PageLoader } from "@/components/layout/PageLoader";
import DashboardLayout from "@/components/layouts/DashboardLayout";
import { DocumentTitle } from "@/components/layout/pageTitle";

// Lazy-loaded feature pages
const DashboardPage = lazy(() => import("@/features/dashboard/pages/DashboardPage").then((m) => ({ default: m.DashboardPage })));
const PatientsPage = lazy(() => import("@/features/patients/pages/PatientsPage").then((m) => ({ default: m.PatientsPage })));
const PatientProfilePage = lazy(() => import("@/features/patient-profile/pages/PatientProfilePage"));
const CommonsPage = lazy(() => import("@/features/commons/pages/CommonsPage"));
const SettingsPage = lazy(() => import("@/features/settings/pages/SettingsPage"));

// Cases
const CaseListPage = lazy(() => import("@/features/cases/pages/CaseListPage"));
const CaseDetailPage = lazy(() => import("@/features/cases/pages/CaseDetailPage"));

// Sessions (Collaboration)
const CalendarPage = lazy(() => import("@/features/calendar/pages/CalendarPage"));
const SessionListPage = lazy(() => import("@/features/collaboration/pages/SessionListPage"));
const SessionDetailPage = lazy(() => import("@/features/collaboration/pages/SessionDetailPage"));

// Decisions
const DecisionDashboardPage = lazy(() => import("@/features/decisions/pages/DecisionDashboardPage"));

// Copilot
const CopilotPage = lazy(() => import("@/features/copilot/pages/CopilotPage"));

// Imaging
const ImagingPage = lazy(() => import("@/features/imaging/pages/ImagingPage"));
const ImagingStudyPage = lazy(() => import("@/features/imaging/pages/ImagingStudyPage"));

// Genomics
const GenomicsPage = lazy(() => import("@/features/genomics/pages/GenomicsPage"));
const GenomicAnalysisPage = lazy(() => import("@/features/genomics/pages/GenomicAnalysisPage"));
const TumorBoardPage = lazy(() => import("@/features/genomics/pages/TumorBoardPage"));
const UploadDetailPage = lazy(() => import("@/features/genomics/pages/UploadDetailPage"));

// Rare Disease
const RareDiseaseWorklistPage = lazy(() => import("@/features/rare-disease/pages/RareDiseaseWorklistPage"));
const OdysseyDetailPage = lazy(() => import("@/features/rare-disease/pages/OdysseyDetailPage"));

// Similar patients
const SimilarityPage = lazy(() => import("@/features/fingerprint/pages/SimilarityPage").then((m) => ({ default: m.SimilarityPage })));

// Reference
const CapabilitiesPage = lazy(() => import("@/features/handbook/pages/CapabilitiesPage").then((m) => ({ default: m.CapabilitiesPage })));
const HandbookPage = lazy(() => import("@/features/handbook/pages/HandbookPage").then((m) => ({ default: m.HandbookPage })));

// Reanalysis
const KbAlertWorklistPage = lazy(() => import("@/features/reanalysis/pages/KbAlertWorklistPage"));

// Admin pages
const AdminDashboardPage = lazy(() => import("@/features/administration/pages/AdminDashboardPage"));
const UsersPage = lazy(() => import("@/features/administration/pages/UsersPage"));
const UserAuditPage = lazy(() => import("@/features/administration/pages/UserAuditPage"));
const RolesPage = lazy(() => import("@/features/administration/pages/RolesPage"));
const AuthProvidersPage = lazy(() => import("@/features/administration/pages/AuthProvidersPage"));
const AiProvidersPage = lazy(() => import("@/features/administration/pages/AiProvidersPage"));
const SystemHealthPage = lazy(() => import("@/features/administration/pages/SystemHealthPage"));

function NotFound() {
  return (
    <div className="empty-state">
      <h1 className="empty-title">There is no page at this address</h1>
      <p className="empty-message">The link may be old, or the address may have a typing error.</p>
      <Link className="link" to="/capabilities">See everything Aurora can do</Link>
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <QueryClientProvider client={queryClient}>
        <BrowserRouter>
          <DocumentTitle />
          <Suspense fallback={<PageLoader />}>
            <Routes>
              {/* Public routes */}
              <Route path="/login" element={<LoginPage />} />
              <Route path="/auth/callback" element={<OidcCallbackPage />} />
              <Route path="/register" element={<RegisterPage />} />

              {/* Protected routes */}
              <Route
                path="/"
                element={
                  <PrivateRoute>
                    <DashboardLayout />
                  </PrivateRoute>
                }
              >
                {/* Dashboard */}
                <Route index element={<DashboardPage />} />

                {/* Cases */}
                <Route path="cases" element={<CaseListPage />} />
                <Route path="cases/:id" element={<CaseDetailPage />} />

                {/* Sessions */}
                <Route path="calendar" element={<CalendarPage />} />
                <Route path="sessions" element={<SessionListPage />} />
                <Route path="sessions/:id" element={<SessionDetailPage />} />

                {/* Patient Profiles */}
                <Route path="profiles" element={<PatientsPage />} />
                <Route path="profiles/:personId" element={<PatientProfilePage />} />

                {/* Decisions */}
                <Route path="decisions" element={<DecisionDashboardPage />} />

                {/* Copilot */}
                <Route path="copilot" element={<CopilotPage />} />

                {/* Imaging */}
                <Route path="imaging" element={<ImagingPage />} />
                <Route path="imaging/studies/:id" element={<ImagingStudyPage />} />

                {/* Genomics */}
                <Route path="genomics" element={<GenomicsPage />} />
                <Route path="genomics/analysis" element={<GenomicAnalysisPage />} />
                <Route path="genomics/tumor-board" element={<TumorBoardPage />} />
                <Route path="genomics/uploads/:id" element={<UploadDetailPage />} />

                {/* Rare Disease */}
                <Route path="rare-disease" element={<RareDiseaseWorklistPage />} />
                <Route path="odysseys/:id" element={<OdysseyDetailPage />} />

                {/* Similar patients */}
                <Route path="similarity" element={<SimilarityPage />} />

                {/* Reference */}
                <Route path="capabilities" element={<CapabilitiesPage />} />
                <Route path="handbook" element={<HandbookPage />} />
                <Route path="handbook/:id" element={<HandbookPage />} />

                {/* Reanalysis */}
                <Route path="kb-alerts" element={<KbAlertWorklistPage />} />

                {/* Commons */}
                <Route path="commons" element={<CommonsPage />} />
                <Route path="commons/:slug" element={<CommonsPage />} />

                {/* Settings */}
                <Route path="settings" element={<SettingsPage />} />

                {/* Admin */}
                <Route element={<AdministrationRoute />}>
                  <Route path="admin" element={<AdminDashboardPage />} />
                  <Route path="admin/users" element={<UsersPage />} />
                  <Route path="admin/user-audit" element={<UserAuditPage />} />
                  <Route path="admin/roles" element={<RolesPage />} />
                  <Route path="admin/auth-providers" element={<AuthProvidersPage />} />
                  <Route path="admin/ai-providers" element={<AiProvidersPage />} />
                  <Route path="admin/system-health" element={<SystemHealthPage />} />
                </Route>

                {/* 404 */}
                <Route path="*" element={<NotFound />} />
              </Route>
            </Routes>
          </Suspense>
        </BrowserRouter>
        {import.meta.env.DEV && <ReactQueryDevtools initialIsOpen={false} />}
      </QueryClientProvider>
    </ErrorBoundary>
  );
}

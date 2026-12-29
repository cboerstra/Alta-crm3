import { Toaster } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import NotFound from "@/pages/NotFound";
import { Route, Switch, useParams } from "wouter";
import ErrorBoundary from "./components/ErrorBoundary";
import { ThemeProvider } from "./contexts/ThemeContext";
import DashboardLayout from "./components/DashboardLayout";
import Home from "./pages/Home";
import Leads from "./pages/Leads";
import LeadProfile from "./pages/LeadProfile";
import Applications from "./pages/Applications";
import ApplicationDetail from "./pages/ApplicationDetail";
import Pipeline from "./pages/Pipeline";
import Webinars from "./pages/Webinars";
import WebinarDetail from "./pages/WebinarDetail";
import LandingPages from "./pages/LandingPages";
import BasePropertyPages from "./pages/BasePropertyPages";
import PublicBasePage from "./pages/PublicBasePage";
import AdCampaigns from "./pages/AdCampaigns";
import Audiences from "./pages/Audiences";
import AdCampaignDetail from "./pages/AdCampaignDetail";
import Templates from "./pages/Templates";
import Automations from "./pages/Automations";
import MarketingAnalytics from "./pages/MarketingAnalytics";
import Scheduling from "./pages/Scheduling";
import Deals from "./pages/Deals";
import Revenue from "./pages/Revenue";
import SettingsPage from "./pages/Settings";
import UserManagement from "./pages/UserManagement";
import JoinInvite from "./pages/JoinInvite";
import ApiKeys from "./pages/ApiKeys";
import PublicLandingPage from "./pages/PublicLandingPage";
import PublicPropertyPage from "./pages/PublicPropertyPage";
import { BASE_PAGE_META, tokenFromSlug } from "@shared/propertyPage";
import PublicLandingThanks from "./pages/PublicLandingThanks";
import PublicBooking from "./pages/PublicBooking";
import About from "./pages/About";
import Contact from "./pages/Contact";
import PrivacyPolicy from "./pages/PrivacyPolicy";
import TermsOfService from "./pages/TermsOfService";
import SmsOptIn from "./pages/SmsOptIn";
import Login from "./pages/Login";
import Setup from "./pages/Setup";
import SmsInbox from "./pages/SmsInbox";
import Payroll from "./pages/Payroll";
import AgentContacts from "./pages/AgentContacts";
import Campaigns from "./pages/Campaigns";
import MortgageClients from "./pages/MortgageClients";
import { useAuth } from "./_core/hooks/useAuth";
import { ShieldAlert } from "lucide-react";

/** /lp/homes-<token> is a client's private property page; every other slug is a landing page. */
function PublicLp() {
  const { slug } = useParams<{ slug: string }>();
  // Added by the server in production builds; the dev server shows the landing page instead.
  if (document.querySelector<HTMLMetaElement>(`meta[name="${BASE_PAGE_META}"]`)?.content === slug) return <PublicBasePage slug={slug} />;
  const token = tokenFromSlug(slug);
  return token ? <PublicPropertyPage key={token} token={token} /> : <PublicLandingPage />;
}

/** Wrapper that only renders children if the current user is an admin */
function AdminRoute({ component: Component }: { component: React.ComponentType }) {
  const { user, loading } = useAuth();

  if (loading) {
    return (
      <div className="flex items-center justify-center py-20">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-brand-green" />
      </div>
    );
  }

  if (user?.role !== "admin") {
    return (
      <div className="flex flex-col items-center justify-center py-20 text-center">
        <div className="h-16 w-16 rounded-full bg-destructive/10 flex items-center justify-center mb-4">
          <ShieldAlert className="h-8 w-8 text-destructive" />
        </div>
        <h2 className="text-xl font-semibold text-foreground mb-2">Access Denied</h2>
        <p className="text-muted-foreground max-w-md">
          You do not have permission to access this page. Contact your administrator to request admin access.
        </p>
      </div>
    );
  }

  return <Component />;
}

function CRMRoutes() {
  return (
    <DashboardLayout>
      <Switch>
        {/* All users can access these */}
        <Route path="/" component={Home} />
        <Route path="/leads" component={Leads} />
        <Route path="/leads/:id" component={LeadProfile} />
        <Route path="/applications" component={Applications} />
        <Route path="/applications/:ref" component={ApplicationDetail} />
        <Route path="/pipeline" component={Pipeline} />
        <Route path="/webinars" component={Webinars} />
        <Route path="/webinars/:id" component={WebinarDetail} />
        <Route path="/landing-pages" component={LandingPages} />
        <Route path="/property-pages" component={BasePropertyPages} />
        <Route path="/property-pages/:id" component={BasePropertyPages} />
        <Route path="/ad-campaigns" component={AdCampaigns} />
        <Route path="/ad-campaigns/:id" component={AdCampaignDetail} />
        <Route path="/audiences" component={Audiences} />
        <Route path="/templates" component={Templates} />
        <Route path="/automations" component={Automations} />
        <Route path="/marketing" component={MarketingAnalytics} />
        <Route path="/scheduling" component={Scheduling} />
        <Route path="/deals" component={Deals} />
        <Route path="/revenue" component={Revenue} />
        <Route path="/sms-inbox" component={SmsInbox} />
        <Route path="/agent-contacts" component={AgentContacts} />
        <Route path="/campaigns" component={Campaigns} />
        <Route path="/mortgage-clients" component={MortgageClients} />
        {/* Admin-only routes */}
        <Route path="/users">
          {() => <AdminRoute component={UserManagement} />}
        </Route>
        <Route path="/api-keys">
          {() => <AdminRoute component={ApiKeys} />}
        </Route>
        <Route path="/settings">
          {() => <AdminRoute component={SettingsPage} />}
        </Route>
        <Route path="/payroll">
          {() => <AdminRoute component={Payroll} />}
        </Route>
        <Route component={NotFound} />
      </Switch>
    </DashboardLayout>
  );
}

function Router() {
  // Older invite links were /?invite=<token>.
  const legacyInvite = typeof window !== "undefined" && window.location.pathname === "/"
    ? new URLSearchParams(window.location.search).get("invite")
    : null;
  if (legacyInvite) return <JoinInvite token={legacyInvite} />;

  return (
    <Switch>
      {/* Auth routes */}
      <Route path="/login" component={Login} />
      <Route path="/join/:token">{(params) => <JoinInvite token={params.token} />}</Route>
      <Route path="/setup" component={Setup} />
      {/* Public routes */}
      <Route path="/lp/:slug/thanks" component={PublicLandingThanks} />
      <Route path="/lp/:slug" component={PublicLp} />
      <Route path="/schedule/:slug" component={PublicBooking} />
      <Route path="/about" component={About} />
      <Route path="/contact" component={Contact} />
      <Route path="/privacy" component={PrivacyPolicy} />
      <Route path="/terms" component={TermsOfService} />
      <Route path="/sms-optin" component={SmsOptIn} />
      {/* CRM routes (protected via DashboardLayout) */}
      <Route component={CRMRoutes} />
    </Switch>
  );
}

function App() {
  return (
    <ErrorBoundary>
      <ThemeProvider defaultTheme="light">
        <TooltipProvider>
          <Toaster richColors position="top-right" />
          <Router />
        </TooltipProvider>
      </ThemeProvider>
    </ErrorBoundary>
  );
}

export default App;

import { PlatformProvider, usePlatform } from './context/PlatformContext';
import { AccountSettingsPage } from './pages/AccountSettingsPage';
import { AdminBookVaultPage } from './pages/AdminBookVaultPage';
import { AdminDashboardPage } from './pages/AdminDashboardPage';
import { AdminDiscoveryPage } from './pages/AdminDiscoveryPage';
import { AdminMonetizationPage } from './pages/AdminMonetizationPage';
import { AuthPage } from './pages/AuthPage';
import { BookVaultPage } from './pages/BookVaultPage';
import { CheckoutPage } from './pages/CheckoutPage';
import { CollectionsPage } from './pages/CollectionsPage';
import { CommunityPage } from './pages/CommunityPage';
import { DiscoverPage } from './pages/DiscoverPage';
import { ExplorePage } from './pages/ExplorePage';
import { FollowingPage } from './pages/FollowingPage';
import { LibraryPage } from './pages/LibraryPage';
import { NotificationsPage } from './pages/NotificationsPage';
import { OnboardingPage } from './pages/OnboardingPage';
import { PublishWorkspacePage } from './pages/PublishWorkspacePage';
import { ReadingListPage } from './pages/ReadingListPage';
import { ReadingPage } from './pages/ReadingPage';
import { VaultCampaignDetailPage } from './pages/VaultCampaignDetailPage';
import { VaultCheckoutPage } from './pages/VaultCheckoutPage';
import { WalletPage } from './pages/WalletPage';
import { WalletTopupCheckoutPage } from './pages/WalletTopupCheckoutPage';
import { WriterAnalyticsPage } from './pages/WriterAnalyticsPage';
import { WriterBookVaultPage } from './pages/WriterBookVaultPage';
import { WriterBooksPage } from './pages/WriterBooksPage';
import { WriterDraftsPage } from './pages/WriterDraftsPage';
import { WriterEarningsPage } from './pages/WriterEarningsPage';
import { WriterOverviewPage } from './pages/WriterOverviewPage';
import { WriterProfilePage } from './pages/WriterProfilePage';
import { WriterPublicationsPage } from './pages/WriterPublicationsPage';

function PlatformRouter() {
  const { route } = usePlatform();

  switch (route.section) {
    case 'auth':
      return <AuthPage />;
    case 'onboarding':
      return <OnboardingPage />;
    case 'settings':
      return <AccountSettingsPage />;
    case 'following':
      return <FollowingPage />;
    case 'community':
      return <CommunityPage postId={route.param} />;
    case 'explore':
      return <ExplorePage initialQuery={route.param ?? ''} />;
    case 'search':
      return <ExplorePage initialQuery={route.param ?? ''} focusSearch />;
    case 'library':
      return <LibraryPage />;
    case 'list':
      return <ReadingListPage listId={route.param} />;
    case 'write':
      return <PublishWorkspacePage targetId={route.param} />;
    case 'writer-overview':
      return <WriterOverviewPage />;
    case 'writer-publications':
      return <WriterPublicationsPage />;
    case 'writer-drafts':
      return <WriterDraftsPage />;
    case 'writer-books':
      return <WriterBooksPage />;
    case 'writer-analytics':
      return <WriterAnalyticsPage publicationId={route.param} />;
    case 'writer-earnings':
      return <WriterEarningsPage />;
    case 'writer-vault':
      return <WriterBookVaultPage />;
    case 'vault':
      return route.param ? (
        <VaultCampaignDetailPage slugOrId={route.param} />
      ) : (
        <BookVaultPage />
      );
    case 'vault-checkout':
      return <VaultCheckoutPage txRef={route.param} />;
    case 'checkout':
      return <CheckoutPage txRef={route.param} />;
    case 'wallet':
      return <WalletPage />;
    case 'wallet-checkout':
      return <WalletTopupCheckoutPage txRef={route.param} />;
    case 'collections':
      return <CollectionsPage />;
    case 'collection':
      return <CollectionsPage slug={route.param} />;
    case 'admin':
      return <AdminDashboardPage initialView="overview" />;
    case 'admin-users':
      return <AdminDashboardPage initialView="users" />;
    case 'admin-monetization':
      return <AdminMonetizationPage />;
    case 'admin-vault':
      return <AdminBookVaultPage />;
    case 'admin-discovery':
      return <AdminDiscoveryPage />;
    case 'notifications':
      return <NotificationsPage />;
    case 'profile':
      return <WriterProfilePage />;
    case 'writer':
      return <WriterProfilePage handle={route.param} />;
    case 'read':
      return <ReadingPage slugOrId={route.param} />;
    case 'discover':
    default:
      return <DiscoverPage />;
  }
}

export default function App() {
  return (
    <PlatformProvider>
      <PlatformRouter />
    </PlatformProvider>
  );
}

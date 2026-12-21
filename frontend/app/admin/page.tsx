import Dashboard from '@/components/staff/Dashboard';

export const metadata = { title: 'Admin dashboard | Coded Fit', robots: { index: false, follow: false } };

export default function Page() {
  return <Dashboard role="admin" />;
}

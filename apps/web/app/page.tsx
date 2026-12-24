import { redirect } from 'next/navigation';

/** Nothing public yet. The dashboard sends you to the login if needed. */
export default function Home() {
  redirect('/dashboard');
}

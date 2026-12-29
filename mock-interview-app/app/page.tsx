import GoogleAnalytics from "@/components/GoogleAnalytics";
import InterviewApp from "@/components/InterviewApp";
import VisitTracker from "@/components/VisitTracker";

export default function Home() {
  return (
    <>
      <InterviewApp />
      <VisitTracker />
      <GoogleAnalytics />
    </>
  );
}

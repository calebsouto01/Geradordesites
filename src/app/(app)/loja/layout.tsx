import LojaTabs from "@/components/LojaTabs";

export default function LojaLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <LojaTabs />
      {children}
    </>
  );
}

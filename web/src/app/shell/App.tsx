import type { ComponentType, ReactNode } from "react";
import { GiftsProvider } from "@/entities/gift";
import { MemberGate, useMember } from "@/entities/member";
import { loadWeek } from "@/entities/week";
import { DevicesPage } from "@/pages/devices";
import { GiftsPage } from "@/pages/gifts";
import { MonthPage } from "@/pages/month";
import { OutsideFamilyPage, SignInPage } from "@/pages/sign-in";
import { WeekPage } from "@/pages/week";
import { LanguageProvider } from "@/shared/i18n";
import { Particles } from "@/shared/particles";
import { useAddress, type View } from "@/shared/routing";
import { LookProvider } from "@/shared/theme";
import styles from "./App.module.css";
import { Header } from "./Header";
import { Tabs } from "./Tabs";

const PAGES: Record<View, ComponentType> = {
  week: WeekPage,
  gifts: GiftsPage,
  month: MonthPage,
  devices: DevicesPage,
};

function Frame({
  tabs,
  canSignOut,
  children,
}: {
  tabs?: ReactNode;
  canSignOut: boolean;
  children: ReactNode;
}) {
  return (
    <div className={styles.app}>
      <Particles variant="page" />
      <Header tabs={tabs} canSignOut={canSignOut} />
      <main className={styles.main}>{children}</main>
    </div>
  );
}

function MemberViews() {
  const { id } = useMember();
  const Page = PAGES[useAddress()];
  return (
    <GiftsProvider memberId={id} loadWeek={loadWeek}>
      <Frame tabs={<Tabs />} canSignOut>
        <Page />
      </Frame>
    </GiftsProvider>
  );
}

export function App() {
  return (
    <LanguageProvider>
      <LookProvider>
        <MemberGate
          signedOut={(unfinished) => <SignInPage unfinished={unfinished} />}
          outside={(email) => <OutsideFamilyPage email={email} />}
          waiting={(content, canSignOut) => (
            <Frame canSignOut={canSignOut}>{content}</Frame>
          )}
        >
          <MemberViews />
        </MemberGate>
      </LookProvider>
    </LanguageProvider>
  );
}

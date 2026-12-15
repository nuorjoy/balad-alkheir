"use client";

import dynamic from "next/dynamic";
import { Navbar } from "@/components/site/navbar";
import { MobileMenu } from "@/components/site/mobile-menu";
import { Hero } from "@/components/site/hero";
import { About } from "@/components/site/about";
import { VisionMission } from "@/components/site/vision-mission";
import { ValuesSection } from "@/components/site/values";
import { Objectives } from "@/components/site/objectives";
import { Methods } from "@/components/site/methods";
import { TeamSection } from "@/components/site/team";
import { MediaGallery } from "@/components/site/media-gallery";
import { LatestBlog } from "@/components/site/latest-blog";
import { FaqSection } from "@/components/site/faq";
import { VolunteerSection } from "@/components/site/volunteer";
import { CtaBanner } from "@/components/site/cta-banner";
import { PartnersSection } from "@/components/site/partners";
import { ContactSection } from "@/components/site/contact-section";
import { Footer } from "@/components/site/footer";
import { BackToTop } from "@/components/site/back-to-top";
import { Preloader } from "@/components/site/preloader";

// Lazy-load heavy interactive components (below the fold) to reduce initial JS.
// NOTE: donations now live at /donate — a real navigable page linked from
// the navbar, hero, mobile menu and CTA banner (the old popup is gone).
const Lightbox = dynamic(
  () => import("@/components/site/lightbox").then((m) => m.Lightbox),
  { ssr: false, loading: () => null }
);

export default function Home() {
  return (
    <>
      <Preloader />
      <Navbar />
      <MobileMenu />

      <div className="min-h-screen flex flex-col">
        <main className="flex-1">
          <Hero />
          <About />
          <VisionMission />
          <ValuesSection />
          <Objectives />
          <Methods />
          <TeamSection />
          <MediaGallery />
          <LatestBlog />
          <FaqSection />
          <VolunteerSection />
          <CtaBanner />
          <PartnersSection />
          <ContactSection />
        </main>

        <Footer />
      </div>

      <BackToTop />

      {/* Lazy-loaded overlays (donate popup is mounted globally via the root layout) */}
      <Lightbox />
    </>
  );
}

import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { ArrowDown, ArrowRight, Heart, Images, Mail, MessageCircle, Sparkles } from "lucide-react";
import { getAccessState } from "@/lib/access";
import { WelcomeSupport } from "@/components/welcome-support";
import styles from "./home.module.css";

export const metadata: Metadata = {
  title: { absolute: "Loveline | A little space for two" },
  description: "Private chats, shared memories, and Open When letters for couples.",
  robots: { index: true, follow: true },
  alternates: { canonical: "https://www.loveline.space" },
};

const features = [
  { icon: MessageCircle, title: "Private chats", description: "Send a good morning, a voice note, or a photo from your day in a chat for just the two of you." },
  { icon: Images, title: "Shared memories", description: "Save favorite moments in Our Space so you can find them again." },
  { icon: Mail, title: "Open When letters", description: "Write a note for the next time they miss you, need a smile, or want to hear from you." },
  { icon: Sparkles, title: "Make it yours", description: "Set a shared theme, choose your own wallpaper, and give each other nicknames." },
];

export default async function Home() {
  const requestHeaders = await headers();
  const state = await getAccessState();
  const member = state.status === "ok" && state.access.is_active;

  // Installed Capacitor shells still use the root URL as their entry point.
  if (requestHeaders.get("user-agent")?.includes("GhostlineApp")) {
    redirect(member ? "/chat" : state.status === "signed_out" ? "/login" : "/unauthorized");
  }

  return (
    <div className={styles.site}>
      <header className={styles.header}>
        <Link href="/" className={styles.brand}>
          <Image src="/icon.svg" alt="" width={38} height={38} unoptimized /> Loveline
        </Link>
        <nav aria-label="Main navigation" className={styles.nav}>
          <a href="#features" className={styles.desktopLink}>Features</a>
          <a href="#join" className={styles.desktopLink}>How to join</a>
          <Link href={member ? "/chat" : "/login"} className={styles.secondary}>{member ? "Open Loveline" : "Log in"}</Link>
        </nav>
      </header>

      <main id="main">
        <section className={styles.hero}>
          <div className={styles.heroCopy}>
            <h1>A little space<br className={styles.desktopLink} /> <em>for two.</em></h1>
            <p>Private chats, shared memories, and letters for the moments you miss each other.</p>
            <div className={styles.actions}>
              {member
                ? <Link className={styles.primary} href="/chat">Open Loveline <ArrowRight size={18} /></Link>
                : <Link className={styles.primary} href="/signup">Get started <ArrowRight size={18} /></Link>}
              <a className={styles.explore} href="#features">Explore features <ArrowDown size={16} /></a>
            </div>
          </div>
          <figure className={styles.preview}>
            <Heart aria-hidden="true" className={styles.previewHeart} />
            <Sparkles aria-hidden="true" className={styles.previewSparkle} />
            <div className={styles.phone}>
              <div className={styles.phoneHeader}><span><Heart size={20} fill="currentColor" /></span><strong>Our chat</strong></div>
              <div className={styles.messages}>
                <span className={styles.time}>Today</span>
                <p>Made it home? ♡</p>
                <p>Just got in. Miss you already.</p>
                <p>Open the letter I left you 💌</p>
              </div>
              <div className={styles.compose}>Message <Heart size={17} /></div>
            </div>
            <figcaption>Illustrated chat preview</figcaption>
          </figure>
        </section>

        <section id="features" className={styles.section}>
          <h2>Made for the everyday moments</h2>
          <div className={styles.features}>
            {features.map(({ icon: Icon, title, description }) => (
              <article key={title} className={styles.feature}>
                <Icon aria-hidden="true" size={24} />
                <h3>{title}</h3>
                <p>{description}</p>
              </article>
            ))}
          </div>
        </section>

        <section id="join" className={styles.section}>
          <div className={styles.join}>
            <h2>How to join Loveline</h2>
            <ol>
              <li>Create an account with your email.</li>
              <li>Confirm your email and sign in.</li>
              <li>Open New chat to find your partner and send a message request.</li>
            </ol>
            <Link className={styles.primary} href={member ? "/chat" : "/login"}>{member ? "Open Loveline" : "Log in"} <ArrowRight size={18} /></Link>
          </div>
        </section>

        <section className={styles.section}>
          <h2>Frequently asked questions</h2>
          <details><summary>Can anyone create an account?</summary><p>Yes. Sign up with your email, or use Google from the login page.</p></details>
          <details><summary>Can I use Loveline on my phone?</summary><p>Yes. Open Loveline in your phone browser and sign in with your account.</p></details>
          <details><summary>What does my partner see?</summary><p>You both see your shared chat and shared theme. Your personal wallpaper is just for you.</p></details>
        </section>
        <section id="support" className={styles.section}>
          <h2>Welcome to Loveline 💚</h2>
          <WelcomeSupport />
        </section>
      </main>
      <footer className={styles.footer}><Link href="/">Loveline</Link><a href="#support">Contact Jai</a><Link href="/privacy">Privacy notice</Link></footer>
    </div>
  );
}

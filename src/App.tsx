import { ThemeProvider } from "styled-components";
import { theme } from "./styles/theme";
import { GlobalStyles } from "./styles/GlobalStyles";
import { Header } from "./components/Header";
import { Hero } from "./components/Hero";
import { WorkGallery } from "./components/WorkGallery";
import { About } from "./components/About";
import { Process } from "./components/Process";
import { Contact } from "./components/Contact";
import { Footer } from "./components/Footer";
import { GoTopButton } from "./components/GoTopButton";
import { useSectionNavigation } from "./hooks/useSectionNavigation";
import { useState } from "react";
import { Booking } from "./components/Booking/Booking";
export default function App() {
  const [bookingOpen, setBookingOpen] = useState(false);
  const [bookingKind, setBookingKind] = useState("consultation");
  useSectionNavigation();
  return (
    <ThemeProvider theme={theme}>
      <GlobalStyles />
      <div
        style={{
          background: "#edc451",
          color: "#111",
          textAlign: "center",
          padding: "10px",
          fontSize: 14,
        }}
      >
        LOCAL DEMO · Fictional data · No external services ·{" "}
        <a href="http://127.0.0.1:8898">Telegram simulator</a>
      </div>
      <a className="skip" href="#main">
        Skip to content
      </a>
      <Header />
      <main id="main">
        <Hero
          onBook={() => {
            setBookingKind("session");
            setBookingOpen(true);
          }}
        />
        <WorkGallery />
        <About />
        <Process />
        <Contact
          onBook={() => {
            setBookingKind("consultation");
            setBookingOpen(true);
          }}
        />
      </main>
      <Footer />
      <GoTopButton />
      <Booking
        open={bookingOpen}
        initialKind={bookingKind}
        onClose={() => setBookingOpen(false)}
      />
    </ThemeProvider>
  );
}

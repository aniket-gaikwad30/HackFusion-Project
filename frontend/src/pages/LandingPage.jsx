import React, { useState } from "react";
import { Link, useNavigate } from "react-router-dom";

const NAV_LINKS = [
  ["Home", "#home"],
  ["Access", "#access"],
  ["Features", "#features"],
  ["Settings", "#settings"],
];

// Mirrors the LangGraph workflow in backend/index.js.
const STEPS = [
  ["Speak or type", "Describe the problem in English, Hindi or Marathi."],
  ["Fill in the gaps", "The assistant asks for missing details, such as the location."],
  ["Check the rules", "It searches policy documents and explains what they say about your case."],
  ["Spot repeats", "It flags similar complaints from the same location in the past week."],
  ["Confirm", "Nothing is submitted until you review it and say yes. You get a reference number."],
];

const CATEGORIES = [
  ["Scholarship", "Delayed, rejected or missing scholarship payments."],
  ["Electricity", "Power cuts, faults and billing problems."],
  ["Harassment", "Treated as sensitive and always sent to a person for review."],
  ["Something else", "Other problems are also sent to a person for review."],
];

const VOICE_LANGUAGES = [
  ["hi-IN", "हिन्दी"],
  ["mr-IN", "मराठी"],
  ["en-IN", "English"],
];

const readStored = (key) => {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
};

const primaryButton =
  "inline-block rounded-full bg-[#205d7c] px-7 py-3.5 text-sm font-semibold text-white transition-colors hover:bg-[#174760]";

export default function LandingPage({ onGetStarted }) {
  const navigate = useNavigate();
  const [menuOpen, setMenuOpen] = useState(false);
  const [voiceLang, setVoiceLang] = useState(
    () => readStored("voiceLang") || "hi-IN"
  );
  const isSignedIn = Boolean(readStored("token"));

  const changeVoiceLang = (code) => {
    setVoiceLang(code);
    try {
      localStorage.setItem("voiceLang", code);
    } catch {
      // Storage is blocked: the choice lasts for this visit only.
    }
  };

  const lines = [
    [80, 90, 290, 10],
    [290, 10, 450, 130],
    [450, 130, 700, 20],
    [700, 20, 900, 100],
    [900, 100, 1100, 15],
    [1100, 15, 1280, 150],
    [80, 90, 160, 350],
    [290, 10, 200, 400],
    [450, 130, 400, 480],
    [700, 20, 520, 440],
    [900, 100, 1000, 450],
    [520, 440, 800, 410],
    [800, 410, 1000, 450],
    [1000, 450, 1060, 550],
    [1060, 550, 780, 520],
    [780, 520, 650, 410],
    [650, 410, 520, 440],
    [800, 410, 900, 300],
    [900, 300, 1280, 270],
  ];

  const points = [
    [80, 90], [290, 10], [450, 130],
    [700, 20], [900, 100], [1100, 15],
    [1280, 150], [160, 350], [200, 400],
    [400, 480], [520, 440], [1000, 450],
    [1060, 550], [780, 520], [650, 410],
    [800, 410], [900, 300], [1280, 270],
  ];

  const features = [
    "English, Hindi and Marathi",
    "Voice or text",
    "Human review for sensitive cases",
    "A reference number for every complaint",
  ];

  const handleGetStarted = () => {
    if (onGetStarted) {
      onGetStarted();
    } else {
      navigate(isSignedIn ? "/dashboard" : "/signup");
    }
  };

  return (
    <div className="bg-white text-[#174f6c]">
    <section
      id="home"
      className="relative min-h-screen overflow-hidden bg-gradient-to-br from-white via-[#eef8fd] to-[#cce8f8] text-[#174f6c]"
    >

      {/* BACKGROUND NETWORK */}
      <div className="pointer-events-none absolute inset-0 overflow-hidden">
        <svg
          viewBox="0 0 1400 650"
          preserveAspectRatio="xMidYMid slice"
          className="h-full w-full opacity-50"
        >
          {lines.map((line, i) => (
            <line
              key={i}
              x1={line[0]}
              y1={line[1]}
              x2={line[2]}
              y2={line[3]}
              stroke="#82b5ce"
              strokeWidth="1.2"
            />
          ))}

          {points.map((point, i) => (
            <g key={i}>
              <circle
                cx={point[0]}
                cy={point[1]}
                r="9"
                fill="#77b8dc"
                opacity="0.12"
              />
              <circle
                cx={point[0]}
                cy={point[1]}
                r="4"
                fill="#5d91aa"
                opacity="0.65"
              />
            </g>
          ))}
        </svg>

        <div className="absolute inset-0 bg-gradient-to-r from-white/35 via-transparent to-transparent" />
      </div>

      {/* NAVIGATION BAR */}
      <header className="relative z-20 mx-auto flex h-[74px] max-w-[1280px] items-center justify-between px-6 md:px-12 lg:px-16">

        {/* LOGO */}
        <a href="#home" className="flex items-center gap-3">

          {/* Replace this SVG with your official logo */}
          <svg
            width="32"
            height="36"
            viewBox="0 0 40 44"
            fill="none"
          >
            <path
              d="M7 10H29L34 15H17L9 23L15 29L26 18"
              stroke="#123B59"
              strokeWidth="5"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            <path
              d="M15 29L21 35L34 22"
              stroke="#1686BD"
              strokeWidth="5"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>

          <span className="text-[21px] font-bold tracking-[1.5px] text-[#245a75]">
            SAMADHAN
          </span>
        </a>

        {/* NAVIGATION LINKS */}
        <nav className="hidden items-center gap-9 md:flex">
          {NAV_LINKS.map(([name, link]) => (
            <a
              key={name}
              href={link}
              className="py-2 text-sm font-medium text-[#526b7b] transition-colors hover:text-[#1686bd]"
            >
              {name}
            </a>
          ))}
        </nav>

        <button
          type="button"
          onClick={() => setMenuOpen(!menuOpen)}
          aria-expanded={menuOpen}
          aria-controls="mobile-menu"
          className="rounded-lg px-3 py-2 text-sm font-medium text-[#245a75] md:hidden"
        >
          {menuOpen ? "Close" : "Menu"}
        </button>

        {menuOpen && (
          <nav
            id="mobile-menu"
            className="absolute inset-x-4 top-full flex flex-col rounded-2xl bg-white p-3 shadow-xl md:hidden"
          >
            {NAV_LINKS.map(([name, link]) => (
              <a
                key={name}
                href={link}
                onClick={() => setMenuOpen(false)}
                className="rounded-lg px-4 py-3 text-sm font-medium hover:bg-[#eef8fd]"
              >
                {name}
              </a>
            ))}
          </nav>
        )}

        {/* TOP GET STARTED */}
        <button
          onClick={handleGetStarted}
          className="hidden rounded-full bg-[#205d7c] px-6 py-3 text-sm sm:block font-semibold text-white shadow-lg shadow-[#205d7c]/15 transition-all duration-300 hover:-translate-y-1 hover:bg-[#174760]"
        >
          Get Started
        </button>

      </header>

      {/* HERO CONTENT */}
      <main className="relative z-10 mx-auto flex min-h-[calc(100vh-74px)] max-w-[1280px] flex-col justify-between px-6 md:px-12 lg:px-16">

        <div className="flex flex-1 items-center py-12 md:py-16">

          <div className="max-w-[790px]">

            {/* SUBHEADING */}
            <p className="mb-7 text-sm font-semibold tracking-wide text-[#3785ac] md:text-[15px]">
              AI-Powered Intelligent Grievance Redressal
            </p>

            {/* MAIN HEADING */}
            <h1 className="mb-7 text-[48px] font-bold leading-[1.08] tracking-[-2px] text-[#174f6c] sm:text-[60px] md:text-[76px] lg:text-[82px]">
              Your Voice.
              <br />

              <span className="text-[#3189bd]">
                Our Intention.
              </span>

              <br />

              Better Governance.
            </h1>

            {/* DESCRIPTION */}
            <p className="mb-10 max-w-[690px] text-base leading-[1.9] text-[#526d7d] md:text-lg">
              Tell Samadhan what went wrong, in your own language. It
              organises your complaint, checks the relevant policy and
              sends it to the grievance team once you confirm.
            </p>

            {/* BUTTONS */}
            <div className="flex flex-wrap items-center gap-4">

              <button
                onClick={handleGetStarted}
                className="group flex items-center gap-3 rounded-full bg-[#205d7c] px-8 py-[18px] text-[15px] font-semibold text-white shadow-xl shadow-[#205d7c]/15 transition-all duration-300 hover:-translate-y-1 hover:bg-[#174760]"
              >
                Get Started

                <span className="text-xl transition-transform duration-300 group-hover:translate-x-1">
                  →
                </span>
              </button>

              <a
                href="#features"
                className="rounded-full border border-[#c6dce8] bg-white/75 px-7 py-[17px] text-[15px] font-medium text-[#245a75] backdrop-blur-sm transition-all duration-300 hover:border-[#3189bd] hover:bg-white"
              >
                See how it works
              </a>

            </div>

          </div>
        </div>

        {/* BOTTOM FEATURE STRIP */}
        <div className="relative flex flex-wrap items-center justify-between gap-x-5 gap-y-4 border-t border-[#b8d2df]/50 py-8 text-[13px] font-medium text-[#245a75] md:text-sm">

          {features.map((feature, index) => (
            <React.Fragment key={feature}>

              <span className="transition-colors duration-300 hover:text-[#1686bd]">
                {feature}
              </span>

              {index !== features.length - 1 && (
                <span className="hidden text-[#91b5c7] md:block">
                  ·
                </span>
              )}

            </React.Fragment>
          ))}

        </div>

      </main>

    </section>

      {/* ACCESS */}
      <section id="access" className="mx-auto max-w-[1280px] px-6 py-20 md:px-12 lg:px-16">
        <h2 className="text-3xl font-bold md:text-4xl">Access your account</h2>

        <div className="mt-10 grid gap-10 md:grid-cols-[3fr_2fr]">
          <div className="rounded-3xl bg-[#eef8fd] p-8 md:p-10">
            <h3 className="text-2xl font-semibold">Citizens</h3>
            <p className="mt-3 max-w-md leading-7 text-[#526d7d]">
              File a grievance with the assistant and confirm it before it is sent.
            </p>
            <div className="mt-7 flex flex-wrap items-center gap-5">
              {isSignedIn ? (
                <Link to="/dashboard" className={primaryButton}>Open my dashboard</Link>
              ) : (
                <>
                  <Link to="/signup" className={primaryButton}>Create account</Link>
                  <Link to="/login" className="text-sm font-semibold underline underline-offset-4">Log in</Link>
                </>
              )}
            </div>
          </div>

          <div className="self-center">
            <h3 className="text-xl font-semibold">Administrators</h3>
            <p className="mt-3 leading-7 text-[#526d7d]">
              Review complaints, set priority, assign departments and officers,
              escalate and resolve.
            </p>
            <Link
              to={isSignedIn ? "/admin" : "/login"}
              className="mt-4 inline-block text-sm font-semibold underline underline-offset-4"
            >
              {isSignedIn ? "Open admin panel" : "Log in as administrator"}
            </Link>
          </div>
        </div>
      </section>

      {/* FEATURES */}
      <section id="features" className="bg-[#123B59] text-white">
        <div className="mx-auto max-w-[1280px] px-6 py-20 md:px-12 lg:px-16">
          <h2 className="text-3xl font-bold md:text-4xl">What happens to your complaint</h2>

          <ol className="mt-12 grid gap-x-8 gap-y-10 md:grid-cols-5">
            {STEPS.map(([title, text], i) => (
              <li key={title} className="relative border-t border-[#77b8dc]/50 pt-6">
                <span className="absolute -top-4 flex h-8 w-8 items-center justify-center rounded-full bg-[#77b8dc] text-sm font-bold text-[#123B59]">
                  {i + 1}
                </span>
                <h3 className="text-lg font-semibold">{title}</h3>
                <p className="mt-2 text-sm leading-6 text-[#c9e2f0]">{text}</p>
              </li>
            ))}
          </ol>

          <h3 className="mt-20 text-2xl font-semibold">What you can report</h3>
          <dl className="mt-6 divide-y divide-white/15">
            {CATEGORIES.map(([name, text]) => (
              <div key={name} className="grid gap-1 py-4 md:grid-cols-[240px_1fr]">
                <dt className="font-semibold">{name}</dt>
                <dd className="text-[#c9e2f0]">{text}</dd>
              </div>
            ))}
          </dl>
        </div>
      </section>

      {/* SETTINGS */}
      <section id="settings" className="mx-auto max-w-[1280px] px-6 py-20 md:px-12 lg:px-16">
        <h2 className="text-3xl font-bold md:text-4xl">Settings</h2>

        <fieldset className="mt-8">
          <legend className="font-semibold">Voice input language</legend>
          <p className="mt-1 text-sm text-[#526d7d]">
            Saved in this browser and used when you speak to the assistant.
          </p>
          <div className="mt-5 flex flex-wrap gap-3">
            {VOICE_LANGUAGES.map(([code, label]) => (
              <label
                key={code}
                className="cursor-pointer rounded-full border border-[#c6dce8] px-6 py-3 text-sm font-medium has-checked:border-[#205d7c] has-checked:bg-[#205d7c] has-checked:text-white has-focus-visible:outline-2 has-focus-visible:outline-offset-2"
              >
                <input
                  type="radio"
                  name="voiceLang"
                  value={code}
                  checked={voiceLang === code}
                  onChange={() => changeVoiceLang(code)}
                  className="sr-only"
                />
                {label}
              </label>
            ))}
          </div>
        </fieldset>
      </section>

      <footer className="border-t border-[#b8d2df]/50 px-6 py-8 text-center text-sm text-[#526d7d]">
        Samadhan, built for HackFusion 4.0
      </footer>
    </div>
  );
}
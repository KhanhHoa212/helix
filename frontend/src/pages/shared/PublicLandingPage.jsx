import React from "react";
import {
  ArrowRight,
  BookOpenCheck,
  CalendarDays,
  ChartNoAxesCombined,
  CheckCircle2,
  Headphones,
  HeartHandshake,
  LogIn,
  MessageCircle,
  Mic2,
  Sparkles,
} from "lucide-react";
import { useNavigate } from "react-router-dom";
import BrandLogo from "../../components/BrandLogo";
import { buttonClassName } from "../../components/UI";

export default function PublicLandingPage() {
  const navigate = useNavigate();
  return (
    <main className="public-home">
      <header className="public-home__nav">
        <button
          type="button"
          className="public-home__logo-button"
          onClick={() => navigate("/welcome")}
          aria-label="HELIX home"
        >
          <BrandLogo />
        </button>
        <span className="public-home__nav-note">
          A thoughtful English learning space for Hope School
        </span>
        <button
          type="button"
          className={buttonClassName({ variant: "secondary" })}
          onClick={() => navigate("/login")}
        >
          <LogIn size={17} />
          Sign in
        </button>
      </header>
      <section className="public-home__hero">
        <div className="public-home__copy">
          <span className="eyebrow">ENGLISH, WITH A CLEARER RHYTHM</span>
          <h1>
            Build confidence
            <br />
            <em>one conversation at a time.</em>
          </h1>
          <p>
            HELIX gives every learner a steady path to better English — guided
            practice, meaningful feedback and progress you can actually see.
          </p>
          <div className="public-home__actions">
            <button
              type="button"
              className={buttonClassName({ size: "lg" })}
              onClick={() => navigate("/login")}
            >
              Start learning <ArrowRight size={18} />
            </button>
            <span>
              <Sparkles size={16} /> Made for the Hope School community
            </span>
          </div>
        </div>
        <div
          className="public-home__visual"
          aria-label="HELIX learning dashboard preview"
        >
          <div className="public-home__orb public-home__orb--one" />
          <div className="public-home__orb public-home__orb--two" />
          <div className="public-home__window">
            <div className="public-home__window-top">
              <span>YOUR LEARNING ROOM</span>
              <i />
              <i />
              <i />
            </div>
            <div className="public-home__window-content">
              <div>
                <small>NEXT UP</small>
                <strong>Speaking practice</strong>
                <span>Thursday · 19:00–20:30</span>
                <div className="public-home__mini-chips">
                  <b>
                    <Mic2 size={13} /> Speaking
                  </b>
                  <b>
                    <MessageCircle size={13} /> Mentor feedback
                  </b>
                </div>
              </div>
              <div className="public-home__progress">
                <small>LEARNING MOMENTUM</small>
                <strong>64%</strong>
                <div>
                  <i />
                </div>
                <span>+12% this month</span>
              </div>
            </div>
            <div className="public-home__cards">
              <span>
                <BookOpenCheck size={18} />
                <b>12 sessions</b>
                <small>completed</small>
              </span>
              <span>
                <CalendarDays size={18} />
                <b>2 tasks</b>
                <small>this week</small>
              </span>
              <span>
                <ChartNoAxesCombined size={18} />
                <b>8.5 / 10</b>
                <small>latest grade</small>
              </span>
            </div>
          </div>
        </div>
      </section>
      <section className="public-home__promise">
        <div>
          <span className="eyebrow">A BETTER WAY TO PRACTICE</span>
          <h2>Everything you need to keep moving.</h2>
        </div>
        <p>
          From your first placement test to your next confident conversation,
          HELIX keeps the journey focused, human and encouraging.
        </p>
      </section>
      <section className="public-home__features">
        <div>
          <BookOpenCheck size={22} />
          <strong>Practice with purpose</strong>
          <span>
            Listening, speaking, reading and writing sessions built around real
            communication.
          </span>
        </div>
        <div>
          <HeartHandshake size={22} />
          <strong>Learn with support</strong>
          <span>
            Get clear mentor feedback while your questions and wins stay in one
            place.
          </span>
        </div>
        <div>
          <CheckCircle2 size={22} />
          <strong>Remember every win</strong>
          <span>
            See your learning history, revisit mistakes and build lasting
            confidence.
          </span>
        </div>
        <div>
          <Headphones size={22} />
          <strong>Find your own rhythm</strong>
          <span>Short, focused practice that fits the way you learn best.</span>
        </div>
      </section>
      <footer className="public-home__footer">
        <span>© 2026 Hope School · HELIX</span>
        <span>Learn with intent · Grow with confidence</span>
      </footer>
    </main>
  );
}

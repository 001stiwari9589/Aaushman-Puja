import React, { useState, useEffect } from 'react';
import { TESTIMONIALS_DATA } from '../data/testimonials';
import { Star, ChevronLeft, ChevronRight, Quote, Flame, Sparkles } from 'lucide-react';
import { useLanguage } from '../context/LanguageContext';

export default function Testimonials() {
  const [reviews, setReviews] = useState(TESTIMONIALS_DATA);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [showForm, setShowForm] = useState(false);
  const [revForm, setRevForm] = useState({ name: '', location: '', puja: '', rating: 5, comment: '' });
  const [revLoading, setRevLoading] = useState(false);
  const [revMsg, setRevMsg] = useState('');
  const [revErr, setRevErr] = useState('');
  const { t, language } = useLanguage();

  const handleReviewSubmit = async (e) => {
    e.preventDefault();
    setRevErr('');
    setRevMsg('');
    setRevLoading(true);
    try {
      const res = await fetch('/api/reviews', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(revForm),
      });
      const data = await res.json();
      if (res.ok && data.success) {
        setRevMsg(data.message || 'Review admin approval ke baad dikhega.');
        setRevForm({ name: '', location: '', puja: '', rating: 5, comment: '' });
      } else {
        setRevErr(data.message || 'Unable to submit review.');
      }
    } catch {
      setRevErr('Unable to submit review right now.');
    } finally {
      setRevLoading(false);
    }
  };

  useEffect(() => {
    fetch('/api/reviews')
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data?.success && Array.isArray(data.reviews) && data.reviews.length > 0) {
          setReviews([...data.reviews, ...TESTIMONIALS_DATA]);
        }
      })
      .catch(() => {
        // Keep default reviews
      });
  }, []);

  const prevSlide = () => {
    setCurrentIndex((prev) => (prev === 0 ? reviews.length - 1 : prev - 1));
  };

  const nextSlide = () => {
    setCurrentIndex((prev) => (prev === reviews.length - 1 ? 0 : prev + 1));
  };

  useEffect(() => {
    if (reviews.length <= 1) return;
    const timer = setInterval(() => {
      setCurrentIndex((prev) => (prev === reviews.length - 1 ? 0 : prev + 1));
    }, 6500);
    return () => clearInterval(timer);
  }, [reviews.length]);

  const current = reviews[currentIndex] || reviews[0];

  return (
    <section
      id="testimonials"
      className="py-14 md:py-20 bg-[#FBEBD0] relative border-y border-[#EBD5B0]"
    >
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="text-center max-w-3xl mx-auto mb-10">
          <div className="font-sans text-xs sm:text-sm tracking-[0.16em] text-[#C8961E] font-bold uppercase mb-2 flex items-center justify-center gap-2">
            <Sparkles className="w-4 h-4" />
            <span>{t.testimonials.badge}</span>
          </div>

          <h2 className="font-heading text-3xl sm:text-4xl lg:text-5xl font-bold text-[#4A1C0C] mb-3">
            {t.testimonials.title}
          </h2>

          <div className="vedic-divider">
            <Flame className="w-5 h-5 text-[#C8961E]" />
          </div>
        </div>

        {/* Review Slider Card */}
        {current && (
          <div className="relative max-w-3xl mx-auto">
            <div className="bg-[#FFFFFF] border border-[#EBD5B0] rounded-2xl p-6 sm:p-10 shadow-[0_8px_24px_rgba(74,28,12,0.08)] text-center relative">
              <div className="absolute top-4 left-6 text-[#EBD5B0] pointer-events-none">
                <Quote className="w-10 h-10" />
              </div>

              <div className="flex justify-center gap-1.5 mb-4">
                {Array.from({ length: current.rating }).map((_, i) => (
                  <Star key={i} className="w-5 h-5 fill-[#C8961E] text-[#C8961E]" />
                ))}
              </div>

              <p className="font-sans text-base sm:text-lg text-[#5D4037] leading-relaxed italic max-w-2xl mx-auto mb-6">
                "{current.comment}"
              </p>

              <div className="flex items-center justify-center gap-3.5">
                <div className="w-12 h-12 rounded-full bg-[#FBEBD0] border border-[#C8961E] flex items-center justify-center font-heading text-base font-bold text-[#4A1C0C] shrink-0">
                  {current.name.split(' ').filter((w) => w !== '&').slice(0, 2).map((w) => w[0]).join('')}
                </div>
                <div className="text-left">
                  <div className="font-heading text-lg font-bold text-[#4A1C0C]">
                    {current.name}
                  </div>
                  <div className="text-xs sm:text-sm text-[#8D6E63] font-medium">
                    {current.puja} • {current.location}
                  </div>
                </div>
              </div>
            </div>

            {reviews.length > 1 && (
              <div className="flex items-center justify-center gap-4 mt-6">
                <button
                  onClick={prevSlide}
                  aria-label="Previous Review"
                  className="w-11 h-11 rounded-full bg-[#FFFFFF] border border-[#EBD5B0] text-[#4A1C0C] flex items-center justify-center hover:border-[#E65100] cursor-pointer"
                >
                  <ChevronLeft className="w-5 h-5" />
                </button>

                <div className="flex gap-2">
                  {reviews.map((_, i) => (
                    <button
                      key={i}
                      onClick={() => setCurrentIndex(i)}
                      aria-label={`Go to review ${i + 1}`}
                      className={`h-2.5 rounded-full transition-all cursor-pointer border-none ${
                        currentIndex === i ? 'w-6 bg-[#E65100]' : 'w-2.5 bg-[#C8961E]/40'
                      }`}
                    />
                  ))}
                </div>

                <button
                  onClick={nextSlide}
                  aria-label="Next Review"
                  className="w-11 h-11 rounded-full bg-[#FFFFFF] border border-[#EBD5B0] text-[#4A1C0C] flex items-center justify-center hover:border-[#E65100] cursor-pointer"
                >
                  <ChevronRight className="w-5 h-5" />
                </button>
              </div>
            )}
          </div>
        )}
        {/* Write a Review Toggle & Form */}
        <div className="max-w-xl mx-auto mt-8 text-center">
          <button
            type="button"
            onClick={() => {
              setShowForm((prev) => !prev);
              setRevErr('');
            }}
            className="btn-saffron-outline text-xs sm:text-sm px-5 py-2 min-h-[42px]"
          >
            {showForm
              ? language === 'hi' ? 'फॉर्म बंद करें' : 'Close Review Form'
              : language === 'hi' ? 'अपना अनुभव लिखें' : 'Share Your Experience'}
          </button>

          {revMsg && (
            <div className="mt-4 bg-emerald-50 border border-emerald-300 text-emerald-800 rounded-xl px-4 py-3 text-sm font-medium">
              ✓ {revMsg}
            </div>
          )}

          {showForm && (
            <form
              onSubmit={handleReviewSubmit}
              className="mt-4 bg-[#FFFFFF] border border-[#EBD5B0] rounded-2xl p-5 text-left shadow-md space-y-3"
            >
              {revErr && (
                <div className="bg-red-50 border border-red-300 text-red-800 rounded-lg px-3 py-2 text-xs">
                  {revErr}
                </div>
              )}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <input
                  type="text"
                  placeholder={language === 'hi' ? 'आपका नाम *' : 'Your Name *'}
                  value={revForm.name}
                  onChange={(e) => setRevForm((p) => ({ ...p, name: e.target.value }))}
                  className="vedic-input text-sm"
                  required
                />
                <input
                  type="text"
                  placeholder={language === 'hi' ? 'शहर *' : 'City *'}
                  value={revForm.location}
                  onChange={(e) => setRevForm((p) => ({ ...p, location: e.target.value }))}
                  className="vedic-input text-sm"
                  required
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <input
                  type="text"
                  placeholder={language === 'hi' ? 'पूजा का नाम *' : 'Puja Name *'}
                  value={revForm.puja}
                  onChange={(e) => setRevForm((p) => ({ ...p, puja: e.target.value }))}
                  className="vedic-input text-sm"
                  required
                />
                <select
                  value={revForm.rating}
                  onChange={(e) => setRevForm((p) => ({ ...p, rating: Number(e.target.value) }))}
                  className="vedic-input text-sm"
                >
                  <option value={5}>5 Stars ★★★★★</option>
                  <option value={4}>4 Stars ★★★★</option>
                  <option value={3}>3 Stars ★★★</option>
                </select>
              </div>
              <textarea
                rows={3}
                placeholder={language === 'hi' ? 'अपना अनुभव लिखें (कम से कम 10 अक्षर) *' : 'Write your review (min 10 characters) *'}
                value={revForm.comment}
                onChange={(e) => setRevForm((p) => ({ ...p, comment: e.target.value }))}
                className="vedic-input text-sm"
                required
              />
              <button
                type="submit"
                disabled={revLoading}
                className="btn-saffron-primary w-full text-sm min-h-[42px]"
              >
                {revLoading ? 'Submitting...' : language === 'hi' ? 'समीक्षा भेजें' : 'Submit Review'}
              </button>
            </form>
          )}
        </div>
      </div>
    </section>
  );
}

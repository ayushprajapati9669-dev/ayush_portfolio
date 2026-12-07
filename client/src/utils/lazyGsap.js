let _gsapPromise = null;
let _gsapWithSTPromise = null;

/**
 * Lazily loads GSAP core once and caches the resolved module.
 */
export function getGsap() {
  if (typeof window !== 'undefined' && window.gsap) {
    return Promise.resolve(window.gsap);
  }
  if (!_gsapPromise) {
    _gsapPromise = import('gsap')
      .then((mod) => {
        const gsap = mod.default || mod;
        if (typeof window !== 'undefined') window.gsap = gsap;
        return gsap;
      })
      .catch((err) => {
        _gsapPromise = null;
        throw err;
      });
  }
  return _gsapPromise;
}

/**
 * Lazily loads GSAP and ScrollTrigger plugin together when scroll-scrub animations require them.
 */
export function getGsapWithScrollTrigger() {
  if (typeof window !== 'undefined' && window.gsap && window.ScrollTrigger) {
    return Promise.resolve({ gsap: window.gsap, ScrollTrigger: window.ScrollTrigger });
  }
  if (!_gsapWithSTPromise) {
    _gsapWithSTPromise = Promise.all([import('gsap'), import('gsap/ScrollTrigger')])
      .then(([gsapMod, stMod]) => {
        const gsap = gsapMod.default || gsapMod;
        const { ScrollTrigger } = stMod;
        try {
          gsap.registerPlugin(ScrollTrigger);
        } catch (_e) {}
        if (typeof window !== 'undefined') {
          window.gsap = gsap;
          window.ScrollTrigger = ScrollTrigger;
        }
        return { gsap, ScrollTrigger };
      })
      .catch((err) => {
        _gsapWithSTPromise = null;
        throw err;
      });
  }
  return _gsapWithSTPromise;
}

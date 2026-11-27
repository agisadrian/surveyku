// Surveyku Tailwind config. MUST match the `tailwind.config` fallback in templates/base.html
// (brand tokens + fonts). Tailwind v3 = the same major the CDN served, so the look is unchanged.
const path = require("path");
const root = path.join(__dirname, "..").split(path.sep).join("/");

// Same object the CDN fallback in base.html receives.
const brand = { theme: { extend: { colors: { brand:'#1c1917','brand-hover':'#292524', secondary:'#c2410c', success:'#0369a1', ink:'#1c1917', muted:'#57534e', surface:'#faf8f5', panel:'#f2eee8', hairline:'rgba(28,25,23,0.10)', slate:{50:'#fafaf9',100:'#f5f5f4',200:'#e7e5e4',300:'#d6d3d1',400:'#a8a29e',500:'#78716c',600:'#57534e',700:'#44403c',800:'#292524',900:'#1c1917',950:'#0c0a09'} }, fontFamily: { display:['Poppins','sans-serif'], body:['Inter','sans-serif'] } } } };

module.exports = {
  content: [
    root + "/templates/**/*.html",
    root + "/apps/**/*.py",
    root + "/frontend/src/**/*.{ts,tsx,js,jsx}",
  ],
  theme: brand.theme,
};

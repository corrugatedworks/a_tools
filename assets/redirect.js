// a_tools © 2026 Utku Coşkuner. Free for non-commercial use only, commercial use is not allowed: PolyForm Noncommercial 1.0.0, see LICENSE.
// Old tool addresses: go to the page named by <link rel="canonical"> (the meta refresh is the fallback).
location.replace(document.querySelector('link[rel="canonical"]').href);

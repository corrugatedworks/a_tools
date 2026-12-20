// Old tool addresses: go to the page named by <link rel="canonical"> (the meta refresh is the fallback).
location.replace(document.querySelector('link[rel="canonical"]').href);

// Copy to config.js (git-ignored) and fill in. The Supabase key is the project's public (anon) key and the realtime
// URL ends with the realtime app key; both are meant to be in the page.
window.DRIFTSCAPE_CONFIG = {
    apiUrl: 'http://localhost',
    planner: 'bayoffundy',
    supabaseUrl: 'https://YOUR-PROJECT.supabase.co',
    supabaseKey: 'YOUR-PUBLIC-KEY',
    // Optional. A Google Maps JavaScript API browser key (restricted to this site's addresses in Google Cloud) turns each day's map
    // interactive; googleMapId is a Map ID for advanced markers (Google's 'DEMO_MAP_ID' works while developing). Without a key, a static map is shown.
    googleMapsKey: '',
    googleMapId: '',
    realtimeUrl: 'wss://realtime.example.com:6001/app/YOUR-APP-KEY?protocol=7&client=st-sdk',
};

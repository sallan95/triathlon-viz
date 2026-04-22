import express from 'express';
import axios from 'axios';
import path from 'path';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = process.env.PORT || 3000;

// RunSignup API configuration
const RUNSIGNUP_API_BASE = 'https://api.runsignup.com/rest';
const API_KEY = process.env.RUNSIGNUP_API_KEY;
const API_SECRET = process.env.RUNSIGNUP_API_SECRET;

// View engine setup
app.set('view engine', 'ejs');
app.set('views', path.join(__dirname, '..', 'views'));

// Static files
app.use(express.static(path.join(__dirname, '..', 'public')));

// Helper to make RunSignup API calls
async function runsignupApi(endpoint, params = {}) {
  const url = `${RUNSIGNUP_API_BASE}${endpoint}`;
  const queryParams = {
    format: 'json',
    ...params
  };

  // Don't include credentials - public API works without them
  console.log('API call:', url, queryParams);

  const response = await axios.get(url, { params: queryParams });

  // Check for API errors
  if (response.data.error) {
    console.error('API error:', response.data.error);
    throw new Error(response.data.error.error_msg || 'API error');
  }

  return response.data;
}

// Parse time string (HH:MM:SS or MM:SS) to seconds
function parseTimeToSeconds(timeStr) {
  if (!timeStr) return null;
  const parts = timeStr.split(':').map(Number);
  if (parts.length === 3) {
    return parts[0] * 3600 + parts[1] * 60 + parts[2];
  } else if (parts.length === 2) {
    return parts[0] * 60 + parts[1];
  }
  return null;
}

// Format seconds to HH:MM:SS
function formatTime(seconds) {
  if (seconds === null || seconds === undefined) return '--:--:--';
  const hrs = Math.floor(seconds / 3600);
  const mins = Math.floor((seconds % 3600) / 60);
  const secs = Math.floor(seconds % 60);
  if (hrs > 0) {
    return `${hrs}:${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
  }
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

// Process triathlon results to extract splits
function processTriathlonResults(results, resultHeaders) {
  // Find split columns from headers
  const splitColumns = {};
  if (resultHeaders) {
    Object.entries(resultHeaders).forEach(([key, label]) => {
      const lowerLabel = label.toLowerCase();
      // Exclude pace fields - only match actual time fields
      if (lowerLabel.includes('swim') && !lowerLabel.includes('pace')) splitColumns.swim = key;
      else if ((lowerLabel === 't1' || lowerLabel.includes('transition 1')) && !lowerLabel.includes('pace')) splitColumns.t1 = key;
      else if (lowerLabel.includes('bike') && !lowerLabel.includes('pace')) splitColumns.bike = key;
      else if ((lowerLabel === 't2' || lowerLabel.includes('transition 2')) && !lowerLabel.includes('pace')) splitColumns.t2 = key;
      else if (lowerLabel.includes('run') && !lowerLabel.includes('running') && !lowerLabel.includes('pace')) splitColumns.run = key;
    });
  }

  return results.map((result, index) => {
    // Extract split times from custom fields or standard fields
    const swimTime = result[splitColumns.swim] || result.swim_time || null;
    const t1Time = result[splitColumns.t1] || result.t1_time || null;
    const bikeTime = result[splitColumns.bike] || result.bike_time || null;
    const t2Time = result[splitColumns.t2] || result.t2_time || null;
    const runTime = result[splitColumns.run] || result.run_time || null;

    const swimSeconds = parseTimeToSeconds(swimTime);
    const t1Seconds = parseTimeToSeconds(t1Time);
    const bikeSeconds = parseTimeToSeconds(bikeTime);
    const t2Seconds = parseTimeToSeconds(t2Time);
    const runSeconds = parseTimeToSeconds(runTime);
    const totalSeconds = parseTimeToSeconds(result.chip_time || result.clock_time);

    return {
      place: result.place || index + 1,
      bib: result.bib || '',
      firstName: result.first_name || '',
      lastName: result.last_name || '',
      age: result.age || null,
      gender: result.gender || '',
      city: result.city || '',
      state: result.state || '',

      // Times as strings for display
      swimTime: swimTime || '--:--',
      t1Time: t1Time || '--:--',
      bikeTime: bikeTime || '--:--',
      t2Time: t2Time || '--:--',
      runTime: runTime || '--:--',
      totalTime: result.chip_time || result.clock_time || '--:--:--',

      // Times in seconds for calculations
      swimSeconds,
      t1Seconds,
      bikeSeconds,
      t2Seconds,
      runSeconds,
      totalSeconds,

      // Age group info
      ageGroup: getAgeGroup(result.age),
      ageGroupPlace: result.age_group_place || null
    };
  });
}

// Get age group category
function getAgeGroup(age) {
  if (!age) return 'Unknown';
  if (age < 20) return 'Under 20';
  if (age < 25) return '20-24';
  if (age < 30) return '25-29';
  if (age < 35) return '30-34';
  if (age < 40) return '35-39';
  if (age < 45) return '40-44';
  if (age < 50) return '45-49';
  if (age < 55) return '50-54';
  if (age < 60) return '55-59';
  if (age < 65) return '60-64';
  if (age < 70) return '65-69';
  return '70+';
}

// Calculate position at each stage
function calculatePositions(results) {
  // Sort by each discipline to get positions
  const withPositions = results.map(r => ({ ...r }));

  // Calculate swim position
  const bySwim = [...withPositions].filter(r => r.swimSeconds).sort((a, b) => a.swimSeconds - b.swimSeconds);
  bySwim.forEach((r, i) => { r.swimPlace = i + 1; });

  // Calculate cumulative T1 position (swim + T1)
  const byT1 = [...withPositions].filter(r => r.swimSeconds && r.t1Seconds)
    .sort((a, b) => (a.swimSeconds + a.t1Seconds) - (b.swimSeconds + b.t1Seconds));
  byT1.forEach((r, i) => { r.t1Place = i + 1; });

  // Calculate bike position (cumulative)
  const byBike = [...withPositions].filter(r => r.swimSeconds && r.t1Seconds && r.bikeSeconds)
    .sort((a, b) => (a.swimSeconds + a.t1Seconds + a.bikeSeconds) - (b.swimSeconds + b.t1Seconds + b.bikeSeconds));
  byBike.forEach((r, i) => { r.bikePlace = i + 1; });

  // Calculate T2 position (cumulative)
  const byT2 = [...withPositions].filter(r => r.swimSeconds && r.t1Seconds && r.bikeSeconds && r.t2Seconds)
    .sort((a, b) => {
      const aTime = a.swimSeconds + a.t1Seconds + a.bikeSeconds + a.t2Seconds;
      const bTime = b.swimSeconds + b.t1Seconds + b.bikeSeconds + b.t2Seconds;
      return aTime - bTime;
    });
  byT2.forEach((r, i) => { r.t2Place = i + 1; });

  // Run position is final place
  withPositions.forEach(r => { r.runPlace = r.place; });

  return withPositions;
}

// Calculate statistics
function calculateStats(results) {
  const totalFinishers = results.length;
  const finishTimes = results.filter(r => r.totalSeconds).map(r => r.totalSeconds);
  const avgFinishTime = finishTimes.length > 0
    ? formatTime(finishTimes.reduce((a, b) => a + b, 0) / finishTimes.length)
    : '--:--:--';

  // Group by age
  const ageGroups = {};
  results.forEach(r => {
    const group = r.ageGroup;
    if (!ageGroups[group]) {
      ageGroups[group] = { count: 0, times: [] };
    }
    ageGroups[group].count++;
    if (r.totalSeconds) {
      ageGroups[group].times.push(r.totalSeconds);
    }
  });

  // Calculate average per age group
  Object.keys(ageGroups).forEach(group => {
    const times = ageGroups[group].times;
    ageGroups[group].avgTime = times.length > 0
      ? formatTime(times.reduce((a, b) => a + b, 0) / times.length)
      : '--:--:--';
  });

  // Gender breakdown
  const genderCounts = { M: 0, F: 0, Other: 0 };
  results.forEach(r => {
    if (r.gender === 'M') genderCounts.M++;
    else if (r.gender === 'F') genderCounts.F++;
    else genderCounts.Other++;
  });

  return {
    totalFinishers,
    avgFinishTime,
    ageGroups,
    genderCounts
  };
}

// Routes

// Home page
app.get('/', (req, res) => {
  res.render('layout', {
    title: 'Triathlon Race Visualizer',
    content: 'index',
    hasCredentials: !!(API_KEY && API_SECRET)
  });
});

// Health check
app.get('/health', (req, res) => {
  res.json({ status: 'ok', hasCredentials: !!(API_KEY && API_SECRET) });
});

// API: Search for races
app.get('/api/search-races', async (req, res) => {
  try {
    const { q, page = 1 } = req.query;
    if (!q) {
      return res.json({ races: [] });
    }

    console.log('Searching for:', q);
    const data = await runsignupApi('/races', {
      name: q,
      results_per_page: 20,
      page,
      only_races_with_results: 'T'
    });
    console.log('Got races:', data.races?.length || 0);

    const races = (data.races || []).map(r => ({
      id: r.race.race_id,
      name: r.race.name,
      date: r.race.last_date || r.race.next_date,
      city: r.race.address?.city || '',
      state: r.race.address?.state || '',
      country: r.race.address?.country_code || 'US',
      events: (r.race.events || []).map(e => ({
        id: e.event_id,
        name: e.name,
        distance: e.distance,
        unit: e.distance_unit
      }))
    }));

    res.json({ races });
  } catch (error) {
    console.error('Search error:', error.message);
    res.status(500).json({ error: 'Failed to search races' });
  }
});

// API: Get race events
app.get('/api/race/:raceId/events', async (req, res) => {
  try {
    const { raceId } = req.params;
    const data = await runsignupApi(`/race/${raceId}`);

    const race = data.race || {};
    const events = (race.events || []).map(e => ({
      id: e.event_id,
      name: e.name,
      distance: e.distance,
      unit: e.distance_unit,
      startTime: e.start_time
    }));

    res.json({
      race: {
        id: race.race_id,
        name: race.name,
        date: race.next_date || race.last_date,
        city: race.address?.city || '',
        state: race.address?.state || ''
      },
      events
    });
  } catch (error) {
    console.error('Get events error:', error.message);
    res.status(500).json({ error: 'Failed to get race events' });
  }
});

// API: Get race results
app.get('/api/race/:raceId/event/:eventId/results', async (req, res) => {
  try {
    const { raceId, eventId } = req.params;
    const { page = 1, perPage = 500, ageGroup, gender, search } = req.query;

    const params = {
      event_id: eventId,
      page,
      results_per_page: perPage
    };

    if (gender) params.gender = gender;
    if (search) {
      const names = search.split(' ');
      if (names[0]) params.first_name = names[0];
      if (names[1]) params.last_name = names[1];
    }

    const data = await runsignupApi(`/race/${raceId}/results/get-results`, params);

    const resultSet = data.individual_results_sets?.[0] || {};
    const rawResults = resultSet.results || [];
    const resultHeaders = resultSet.results_headers || {};

    let results = processTriathlonResults(rawResults, resultHeaders);
    results = calculatePositions(results);

    // Filter by age group on server side
    if (ageGroup && ageGroup !== 'all') {
      results = results.filter(r => r.ageGroup === ageGroup);
    }

    const stats = calculateStats(results);

    res.json({
      resultSetName: resultSet.individual_result_set_name || 'Results',
      results,
      stats,
      headers: resultHeaders,
      totalCount: rawResults.length
    });
  } catch (error) {
    console.error('Get results error:', error.message);
    res.status(500).json({ error: 'Failed to get race results' });
  }
});

// Race visualization page
app.get('/race/:raceId/event/:eventId', async (req, res) => {
  try {
    const { raceId, eventId } = req.params;

    // Fetch race info
    const raceData = await runsignupApi(`/race/${raceId}`);
    const race = raceData.race || {};
    const event = (race.events || []).find(e => e.event_id == eventId) || {};

    res.render('layout', {
      title: `${race.name || 'Race'} - ${event.name || 'Event'}`,
      content: 'race',
      race: {
        id: raceId,
        name: race.name,
        date: race.next_date || race.last_date,
        city: race.address?.city || '',
        state: race.address?.state || ''
      },
      event: {
        id: eventId,
        name: event.name,
        distance: event.distance,
        unit: event.distance_unit
      }
    });
  } catch (error) {
    console.error('Race page error:', error.message);
    res.render('layout', {
      title: 'Error',
      content: 'index',
      error: 'Failed to load race data'
    });
  }
});

// Start server
app.listen(PORT, () => {
  console.log(`Triathlon Visualizer running at http://localhost:${PORT}`);
  if (!API_KEY || !API_SECRET) {
    console.warn('Warning: RUNSIGNUP_API_KEY and RUNSIGNUP_API_SECRET not set in .env');
  }
});

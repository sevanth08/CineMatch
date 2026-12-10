const rows = [
["Inception",2010,"Sci-Fi|Thriller","heist|dreams|mind-bending","Christopher Nolan"],
["Interstellar",2014,"Sci-Fi|Drama","space|time|family","Christopher Nolan"],
["The Prestige",2006,"Mystery|Drama","rivalry|mystery|obsession","Christopher Nolan"],
["Memento",2000,"Mystery|Thriller","memory|revenge|mind-bending","Christopher Nolan"],
["The Dark Knight",2008,"Action|Crime","crime|justice|chaos","Christopher Nolan"],
["Heat",1995,"Crime|Thriller","heist|crime|rivalry","Michael Mann"],
["Ocean's Eleven",2001,"Crime|Comedy","heist|friendship|caper","Steven Soderbergh"],
["The Italian Job",2003,"Crime|Action","heist|revenge|caper","F. Gary Gray"],
["Baby Driver",2017,"Action|Crime","heist|music|romance","Edgar Wright"],
["Back to the Future",1985,"Sci-Fi|Comedy","time|family|coming of age","Robert Zemeckis"],
["Arrival",2016,"Sci-Fi|Drama","time|language|mind-bending","Denis Villeneuve"],
["Groundhog Day",1993,"Comedy|Romance","time|romance|redemption","Harold Ramis"],
["Edge of Tomorrow",2014,"Sci-Fi|Action","time|survival|war","Doug Liman"],
["Palm Springs",2020,"Comedy|Romance","time|romance|redemption","Max Barbakow"],
["Lady Bird",2017,"Drama|Comedy","coming of age|family|friendship","Greta Gerwig"],
["Boyhood",2014,"Drama","coming of age|family|time","Richard Linklater"],
["The Perks of Being a Wallflower",2012,"Drama|Romance","coming of age|friendship|music","Stephen Chbosky"],
["Whiplash",2014,"Drama|Music","music|obsession|rivalry","Damien Chazelle"],
["La La Land",2016,"Romance|Music","music|romance|dreams","Damien Chazelle"],
["Singin' in the Rain",1952,"Musical|Comedy","music|romance|hollywood","Stanley Donen"],
["Casablanca",1942,"Romance|Drama","romance|war|sacrifice","Michael Curtiz"],
["Sunset Boulevard",1950,"Drama|Noir","hollywood|obsession|crime","Billy Wilder"],
["Some Like It Hot",1959,"Comedy|Romance","caper|friendship|hollywood","Billy Wilder"],
["Parasite",2019,"Thriller|Drama","class|crime|family","Bong Joon-ho"],
["Se7en",1995,"Crime|Thriller","crime|mystery|obsession","David Fincher"],
["Gone Girl",2014,"Mystery|Thriller","mystery|revenge|marriage","David Fincher"],
["Spirited Away",2001,"Animation|Fantasy","coming of age|folklore|family","Hayao Miyazaki"],
["Spider-Man: Into the Spider-Verse",2018,"Animation|Action","coming of age|family|friendship","Bob Persichetti"],
["The Grand Budapest Hotel",2014,"Comedy|Crime","caper|friendship|mystery","Wes Anderson"],
["Knives Out",2019,"Mystery|Comedy","mystery|family|class","Rian Johnson"],
["Mad Max: Fury Road",2015,"Action|Sci-Fi","survival|chaos|revenge","George Miller"],
["The Matrix",1999,"Sci-Fi|Action","mind-bending|rebellion|survival","The Wachowskis"],
["Blade Runner 2049",2017,"Sci-Fi|Drama","mind-bending|memory|space","Denis Villeneuve"],
["Her",2013,"Romance|Sci-Fi","romance|memory|loneliness","Spike Jonze"],
["Eternal Sunshine of the Spotless Mind",2004,"Romance|Drama","memory|romance|mind-bending","Michel Gondry"],
["Coco",2017,"Animation|Family","music|family|folklore","Lee Unkrich"],
["Drishyam",2013,"Thriller|Drama","family|crime|mystery","Jeethu Joseph"],
["Lagaan",2001,"Drama|Sport","underdog|rebellion|friendship","Ashutosh Gowariker"],
["3 Idiots",2009,"Comedy|Drama","coming of age|friendship|class","Rajkumar Hirani"],
["Kantara",2022,"Thriller|Fantasy","folklore|revenge|class","Rishab Shetty"],
["Baahubali: The Beginning",2015,"Action|Fantasy","revenge|rebellion|family","S. S. Rajamouli"]
];

export const catalogue = rows.map(([title, year, genres, themes, director]) => ({
  title, year, genres: genres.split("|"), themes: themes.split("|"), director
}));

export const catalogueGenres = [...new Set(catalogue.flatMap((movie) => movie.genres))].sort();
export const catalogueThemes = [...new Set(catalogue.flatMap((movie) => movie.themes))].sort();

function vector(movie) {
  const result = {};
  movie.genres.forEach((genre) => { result["g:" + genre] = 1; });
  movie.themes.forEach((theme) => { result["t:" + theme] = 1.6; });
  result["d:" + movie.director] = 0.9;
  return result;
}

function cosine(a, b) {
  let dot = 0, aa = 0, bb = 0;
  Object.keys(a).forEach((key) => {
    aa += a[key] * a[key];
    if (b[key]) dot += a[key] * b[key];
  });
  Object.keys(b).forEach((key) => { bb += b[key] * b[key]; });
  return aa && bb ? dot / Math.sqrt(aa * bb) : 0;
}

export function recommendFromCatalogue(favourites, selectedThemes, genre) {
  const profile = {};
  const add = (source, weight) => Object.keys(source).forEach((key) => {
    profile[key] = (profile[key] || 0) + source[key] * weight;
  });
  favourites.forEach((title) => {
    const movie = catalogue.find((item) => item.title === title);
    if (movie) add(vector(movie), 1);
  });
  selectedThemes.forEach((theme) => {
    const key = "t:" + theme;
    profile[key] = (profile[key] || 0) + 2.2;
  });
  return catalogue
    .filter((movie) => !favourites.includes(movie.title) && (!genre || movie.genres.includes(genre)))
    .map((movie) => {
      const score = cosine(vector(movie), profile);
      const reasons = [];
      const matching = movie.themes.filter((theme) => selectedThemes.includes(theme));
      if (matching.length) reasons.push("Matches your themes: " + matching.join(", "));
      const sameDirector = favourites.find((title) =>
        catalogue.find((item) => item.title === title)?.director === movie.director
      );
      if (sameDirector) reasons.push("Same director as " + sameDirector);
      return { ...movie, score, reasons };
    })
    .filter((movie) => movie.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, 6);
}
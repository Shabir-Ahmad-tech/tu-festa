"use strict";

const query = new URLSearchParams(location.search);
query.set("tool", "password");
location.replace("/?" + query + location.hash);

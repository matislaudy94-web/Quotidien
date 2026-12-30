-- Suite du calendrier des grilles du jour : du 20/01/2027 au 07/05/2028 (474 jours), à la suite des 30 jours déjà programmés.
-- Même ordre que « Créer une session » dans admin.html : fin des grilles de grilles.js, puis ordre_serveur.js (identifiants seuls).
-- N'ajoute que des jours absents : un jour déjà programmé garde sa grille. Peut être rejoué sans effet.
-- Retour arrière : update public.sessions set calendrier = (select jsonb_object_agg(key, value) from jsonb_each(calendrier)
--   where key < '2027-01-20') where id = 'S261221101038';
do $$
declare
  v_session constant text := 'S261221101038';
  v_debut constant date := '2027-01-20';
  v_ids text[] := regexp_split_to_array(btrim('
    g37 g32 g29 g38 g30 g33 g39 g41 g34 g42 g40 g43 g44 g35 g45 b211 b123 b117 b241 b04
    b281 b15 b291 b100 b301 b26 b131 b311 b143 b321 b65 b331 b163 b341 b158 b351 b83 b361 b38 b105
    b371 b174 b381 b78 b391 b193 b401 b189 b411 b204 b421 b229 b431 b235 b441 b253 b451 b269 b271 b46
    b51 b219 b124 b111 b250 b01 b287 b11 b297 b91 b309 b21 b135 b312 b148 b322 b61 b332 b164 b347
    b151 b357 b81 b369 b31 b106 b372 b179 b382 b74 b392 b195 b402 b190 b412 b207 b422 b230 b432 b237
    b442 b259 b457 b261 b275 b41 b58 b212 b125 b112 b08 b242 b288 b12 b299 b92 b307 b23 b136 b313
    b150 b323 b64 b333 b169 b348 b152 b358 b82 b370 b32 b107 b373 b180 b383 b75 b393 b199 b403 b185
    b413 b208 b429 b221 b437 b231 b449 b251 b458 b262 b279 b42 b55 b213 b126 b113 b10 b243 b14 b282
    b300 b94 b308 b24 b138 b317 b141 b327 b62 b339 b161 b154 b342 b359 b84 b367 b33 b109 b379 b171
    b387 b71 b399 b191 b407 b181 b417 b201 b427 b222 b438 b232 b450 b252 b264 b452 b280 b43 b56 b214
    b130 b115 b02 b247 b13 b289 b292 b93 b302 b28 b132 b318 b142 b329 b63 b337 b162 b155 b343 b360
    b362 b85 b34 b108 b377 b172 b388 b72 b400 b192 b408 b182 b420 b202 b428 b224 b439 b233 b447 b254
    b265 b459 b272 b47 b52 b220 b121 b116 b03 b18 b244 b298 b283 b95 b303 b29 b133 b145 b314 b330
    b334 b66 b165 b159 b368 b344 b86 b352 b39 b101 b378 b173 b389 b73 b397 b194 b187 b409 b414 b223
    b203 b430 b433 b238 b443 b260 b263 b277 b453 b50 b53 b118 b215 b127 b245 b19 b293 b05 b284 b98
    b22 b304 b137 b144 b319 b324 b338 b153 b68 b363 b166 b345 b89 b353 b35 b102 b176 b374 b390 b394
    b76 b196 b410 b188 b415 b227 b205 b440 b423 b448 b234 b270 b255 b278 b454 b48 b54 b217 b114 b128
    b20 b246 b06 b294 b290 b305 b96 b134 b30 b315 b146 b325 b156 b335 b69 b364 b167 b346 b90 b354
    b36 b103 b380 b177 b384 b398 b404 b79 b183 b197 b416 b209 b225 b268 b434 b257 b239 b424 b57 b444
    b460 b273 b218 b44 b119 b122 b16 b295 b248 b285 b310 b316 b07 b326 b99 b336 b140 b365 b160 b25
    b355 b147 b104 b70 b375 b168 b175 b349 b385 b87 b395 b40 b405 b77 b184 b198 b206 b240 b226 b418
    b266 b60 b258 b435 b129 b425 b49 b445 b17 b455 b120 b274 b249 b216 b320 b296 b09 b286 b328 b340
    b306 b97 b366 b139 b356 b157 b376 b110 b386 b27 b396 b149 b406 b170 b186 b67 b236 b350 b267 b178
    b256 b80 b88 b436 b37 b426 b200 b45 b228 b446 b210 b456 b419 b276
  ', E' \n'), '\s+');
  v_suite jsonb; v_manque text;
begin
  if array_length(v_ids, 1) <> 474 or (select count(distinct x) from unnest(v_ids) x) <> 474 then raise exception 'liste incomplète ou en double'; end if;
  select string_agg(x, ' ') into v_manque from unnest(v_ids) x where x like 'b%' and not exists (select 1 from public.grilles_serveur g where g.id = x);
  if v_manque is not null then raise exception 'grilles absentes de la base : %', v_manque; end if;
  if exists (select 1 from public.sessions s, jsonb_each_text(s.calendrier) e where s.id = v_session and e.key < v_debut::text and e.value = any (v_ids)) then
    raise exception 'une grille de la suite est déjà programmée avant le %', v_debut; end if;
  select jsonb_object_agg(to_char(v_debut + (n::int - 1), 'YYYY-MM-DD'), x) into v_suite from unnest(v_ids) with ordinality u(x, n);
  update public.sessions set calendrier = v_suite || calendrier where id = v_session;
  if not found then raise exception 'session introuvable'; end if;
end $$;

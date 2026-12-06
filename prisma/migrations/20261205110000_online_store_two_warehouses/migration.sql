BEGIN;
CREATE OR REPLACE VIEW stock_app_store.fulfillment_warehouses AS
SELECT w.id, w.name,
  CASE WHEN lower(btrim(w.name)) = 'lipjan' THEN 0
       WHEN lower(btrim(w.name)) IN ('prishtin','prishtinë','prishtina') THEN 1 ELSE 2 END AS priority
FROM public."Warehouse" w
CROSS JOIN stock_app_store.settings s
WHERE w.active AND (
  lower(btrim(w.name)) IN ('lipjan','prishtin','prishtinë','prishtina')
  OR (w.id=s.warehouse_id AND NOT EXISTS (
    SELECT 1 FROM public."Warehouse" named WHERE named.active
      AND lower(btrim(named.name)) IN ('lipjan','prishtin','prishtinë','prishtina')
  ))
);

CREATE OR REPLACE VIEW stock_app_store.products AS
SELECT p.id,p.name,p.brand,p."createdAt",NULL::integer AS "categoryId",
  (array_agg(v."imagePath" ORDER BY v.id) FILTER (WHERE v."imagePath" LIKE 'https://%'))[1] AS "imagePath",
  jsonb_agg(jsonb_build_object('id',v.id,'size',v.size,'color',v.color,
    'label',concat_ws(' · ',NULLIF(v.color,''),NULLIF(v.size,'')),
    'imagePath',CASE WHEN v."imagePath" LIKE 'https://%' THEN v."imagePath" END,
    'unitPriceCents',(v.price*100)::bigint,'available',GREATEST(0,LEAST(v.stock,COALESCE(levels.largest,0))),
    'totalAvailable',COALESCE(levels.total,0), 'warehouseAvailability',COALESCE(levels.warehouses,'{}'::jsonb))
    ORDER BY v.id) AS variants
FROM stock_app_store.settings s
JOIN public."Product" p ON p.id=ANY(s.published_ids)
JOIN public."Variant" v ON v."productId"=p.id AND v.active AND v.price>=0
LEFT JOIN LATERAL (
  SELECT max(GREATEST(0,l.quantity)) AS largest, sum(GREATEST(0,l.quantity)) AS total,
    jsonb_object_agg(w.id, GREATEST(0,LEAST(v.stock,l.quantity))) AS warehouses
  FROM stock_app_store.fulfillment_warehouses w
  JOIN public."StockLevel" l ON l."warehouseId"=w.id AND l."variantId"=v.id
) levels ON true
GROUP BY p.id;

CREATE TABLE IF NOT EXISTS stock_app_store.checkout_requests (
  id uuid PRIMARY KEY,
  payload_hash text NOT NULL,
  order_id integer REFERENCES public."Order"(id) ON DELETE SET NULL,
  delivery_cents integer
);


CREATE OR REPLACE FUNCTION stock_app_store.place_order(request_id uuid, data jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE
  store stock_app_store.settings%ROWTYPE;
  recorded_lines text[] := ARRAY[]::text[];
  line record;
  order_number integer;
  first_variant integer;
  warehouse_name text;
  total numeric := 0;
  delivery integer;
  units integer := 0;
  request stock_app_store.checkout_requests%ROWTYPE;
  items jsonb := data->'items';
BEGIN
  IF request_id IS NULL OR data IS NULL OR jsonb_typeof(items) IS DISTINCT FROM 'array'
    OR length(btrim(coalesce(data->>'name',''))) NOT BETWEEN 2 AND 100
    OR coalesce(data->>'phone','') !~ '^\+?[0-9]{7,15}$'
    OR length(btrim(coalesce(data->>'city',''))) NOT BETWEEN 2 AND 100
    OR length(btrim(coalesce(data->>'address',''))) NOT BETWEEN 3 AND 200
    OR length(coalesce(data->>'notes','')) > 500
  THEN RAISE EXCEPTION USING ERRCODE='P7200', MESSAGE='invalid checkout'; END IF;
  IF jsonb_array_length(items) NOT BETWEEN 1 AND 50 THEN
    RAISE EXCEPTION USING ERRCODE='P7200', MESSAGE='invalid items';
  END IF;

  INSERT INTO stock_app_store.checkout_requests(id,payload_hash) VALUES(request_id,encode(sha256(convert_to(data::text,'UTF8')),'hex')) ON CONFLICT DO NOTHING;
  IF NOT FOUND THEN
    SELECT * INTO request FROM stock_app_store.checkout_requests WHERE id=request_id;
    IF request.payload_hash IS DISTINCT FROM encode(sha256(convert_to(data::text,'UTF8')),'hex') OR request.order_id IS NULL THEN
      RAISE EXCEPTION USING ERRCODE='P7201', MESSAGE='checkout request already used';
    END IF;
    SELECT whatsapp_number INTO store.whatsapp_number FROM stock_app_store.settings;
    SELECT w.name INTO warehouse_name FROM public."Order" o LEFT JOIN public."Warehouse" w ON w.id=o."warehouseId" WHERE o.id=request.order_id;
    RETURN jsonb_build_object('warehouseName',warehouse_name,'orderNumber',request.order_id,'whatsappNumber',store.whatsapp_number,'deliveryCents',request.delivery_cents);
  END IF;

  SELECT s.* INTO store FROM stock_app_store.settings s;
  IF NOT FOUND THEN RAISE EXCEPTION USING ERRCODE='P7202', MESSAGE='store unavailable'; END IF;

  IF jsonb_typeof(to_jsonb(store)->'presentation'->'deliveryCents') = 'number' THEN
    delivery := (to_jsonb(store)->'presentation'->>'deliveryCents')::integer;
  END IF;
  IF data->>'deliveryCents' IS DISTINCT FROM delivery::text THEN
    RAISE EXCEPTION USING ERRCODE='P7201', MESSAGE='delivery changed';
  END IF;

  -- Lock both depots' inventory in one order so competing checkouts see the latest quantities.
  PERFORM l.id FROM public."StockLevel" l
  JOIN stock_app_store.fulfillment_warehouses w ON w.id=l."warehouseId"
  WHERE l."variantId" IN (SELECT i."variantId" FROM jsonb_to_recordset(items) AS i("variantId" integer))
  ORDER BY l."variantId", l."warehouseId" FOR UPDATE OF l;

  SELECT w.id, w.name INTO store.warehouse_id, warehouse_name
  FROM stock_app_store.fulfillment_warehouses w
  WHERE NOT EXISTS (
    SELECT 1 FROM jsonb_to_recordset(items) AS i("variantId" integer, quantity integer)
    LEFT JOIN public."StockLevel" l ON l."variantId"=i."variantId" AND l."warehouseId"=w.id
    WHERE i.quantity IS NULL OR i.quantity NOT BETWEEN 1 AND 99 OR COALESCE(l.quantity,0)<i.quantity
  )
  ORDER BY w.priority, w.id LIMIT 1;
  IF NOT FOUND THEN RAISE EXCEPTION USING ERRCODE='P7203', MESSAGE='no warehouse can fulfill the whole order'; END IF;

  FOR line IN
    SELECT i."variantId", i.quantity, i."unitPriceCents", v.price, v.size, v.color, p.name
    FROM jsonb_to_recordset(items) AS i("variantId" integer, quantity integer, "unitPriceCents" bigint)
    JOIN public."Variant" v ON v.id=i."variantId" AND v.active AND v.price>=0
    JOIN public."Product" p ON p.id=v."productId" AND p.id=ANY(store.published_ids)
    ORDER BY i."variantId"
  LOOP
    IF line.quantity IS NULL OR line.quantity NOT BETWEEN 1 AND 99 OR line."unitPriceCents" IS DISTINCT FROM (line.price * 100)::bigint THEN
      RAISE EXCEPTION USING ERRCODE='P7201', MESSAGE='quantity or price changed';
    END IF;
    IF first_variant IS NULL THEN first_variant := line."variantId"; END IF;
    UPDATE public."StockLevel" SET quantity=quantity-line.quantity, "updatedAt"=now()
      WHERE "variantId"=line."variantId" AND "warehouseId"=store.warehouse_id AND quantity>=line.quantity;
    IF NOT FOUND THEN RAISE EXCEPTION USING ERRCODE='P7201', MESSAGE='stock changed'; END IF;
    UPDATE public."Variant" SET stock=stock-line.quantity, "updatedAt"=now()
      WHERE id=line."variantId" AND active AND price=line.price AND stock>=line.quantity;
    IF NOT FOUND THEN RAISE EXCEPTION USING ERRCODE='P7201', MESSAGE='stock changed'; END IF;
    units := units+line.quantity;
    total := total+line.quantity*line.price;
    recorded_lines := array_append(recorded_lines, concat_ws(' · ', line.name, line.color, line.size, line.quantity || ' × ' || line.price || ' ' || store.currency));
  END LOOP;

  IF (SELECT count(*) FROM public."Variant" v
      WHERE v.active AND v."productId"=ANY(store.published_ids)
        AND v.id IN (SELECT i."variantId" FROM jsonb_to_recordset(items) AS i("variantId" integer))) <> jsonb_array_length(items)
    OR total > 99999999.99
  THEN RAISE EXCEPTION USING ERRCODE='P7201', MESSAGE='catalog changed'; END IF;

  INSERT INTO public."Order" ("warehouseId","variantId","customerName",phone,notes,status,source,quantity,"updatedAt")
    VALUES(store.warehouse_id,first_variant,data->>'name',data->>'phone',
      'Online Store · Porosi online' || chr(10) || (data->>'address') || ', ' || (data->>'city') || chr(10) || 'Pagesë në dorëzim'
      || CASE WHEN delivery IS NULL THEN '' ELSE chr(10) || 'Dërgesa: ' || (delivery / 100.0)::numeric(10,2)::text END
      || chr(10) || array_to_string(recorded_lines, chr(10))
      || chr(10) || 'Gjithsej: ' || (total + COALESCE(delivery,0)/100.0)::numeric(12,2)::text || ' ' || store.currency
      || CASE WHEN coalesce(data->>'notes','') = '' THEN '' ELSE chr(10) || 'Shënim: ' || (data->>'notes') END,
      'NEW','STORE',units,now()) RETURNING id INTO order_number;
  INSERT INTO public."OrderItem" ("orderId","variantId",quantity)
    SELECT order_number,i."variantId",i.quantity FROM jsonb_to_recordset(items) AS i("variantId" integer, quantity integer);
  UPDATE stock_app_store.checkout_requests SET order_id=order_number, delivery_cents=delivery WHERE id=request_id;
  RETURN jsonb_build_object('warehouseName',warehouse_name,'orderNumber',order_number,'whatsappNumber',store.whatsapp_number,'deliveryCents',delivery);
END;
$$;
REVOKE ALL ON FUNCTION stock_app_store.place_order(uuid,jsonb) FROM PUBLIC;

COMMIT;

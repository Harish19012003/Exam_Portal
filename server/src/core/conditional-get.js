/**
 * Fast conditional GET: set a cheap ETag and return 304 before loading a large body.
 * Express keeps a pre-set ETag and will not rebuild one from the JSON payload.
 */
export const sendConditionalJson = async (req, res, { etag, load, send }) => {
  res.setHeader('Cache-Control', 'private, must-revalidate');
  res.setHeader('ETag', etag);
  if (req.fresh) {
    res.status(304).end();
    return;
  }
  const data = await load();
  return send(res, data);
};

export const generationEtag = (scope, gen) => `"${scope}-${Number(gen) || 0}"`;

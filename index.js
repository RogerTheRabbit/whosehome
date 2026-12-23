import cors from "cors";
import express from "express";

const app = express();
const port = 3000;
app.use(
  cors({
    origin: "*", // TODO Read from env var for production
  }),
);

const STATUS = Object.freeze({
  ONLINE: "ONLINE",
  OFFLINE: "OFFLINE",
  SLEEPING: "SLEEPING",
});

const USERS = JSON.parse(process.env.USERS || "{}");

console.log("Users:", USERS);

app.get("/", async (req, res) => {
  let user = req.query.user;
  if (
    user === null ||
    user === undefined ||
    USERS[user] === undefined ||
    USERS[user] === null
  ) {
    return res
      .status(404)
      .send(
        `Unknown user: ${user}. Make sure you are setting the ?user=[NAME] query param`,
      );
  }

  let result;
  try {
    result = await fetchClients();
  } catch (err) {
    console.log("Failed fetching clients:", err);
    return res.sendStatus(500);
  }

  let devices = await result.json();
  let onlineDevices = devices.data.filter((device) =>
    USERS[user].deviceIds.includes(device.id),
  );

  res.send(onlineDevices.length > 0);
});

app.get("/all", async (req, res) => {
  let resp = [];

  if (await isDemoModeOn()) {
    for (const [name, _] of Object.entries(USERS)) {
      resp.push({
        name: name,
        status: STATUS.ONLINE,
        color: `${USERS[name].color}`,
      });
    }
    return res.send(resp);
  }

  let result;
  try {
    result = await fetchClients();
  } catch (err) {
    console.log("Failed fetching clients:", err);
    return res.sendStatus(500);
  }

  let devices = await result.json();
  let onlineDevices = devices.data.map((device) => device.id);
  for (const [name, users] of Object.entries(USERS)) {
    let online = users.deviceIds.some((deviceId) =>
      onlineDevices.includes(deviceId),
    );

    let status = online ? STATUS.ONLINE : STATUS.OFFLINE;

    if (status === STATUS.ONLINE && users.sleepState) {
      let sleeping = await fetchSleeping(name, users);
      if (sleeping) {
        status = STATUS.SLEEPING;
      }
    }

    resp.push({
      name: name,
      status: status,
      color: `${USERS[name].color}`,
    });
  }

  res.send(resp);
});

app.listen(port, () => {
  console.log(`Listening on port ${port}`);
});

const fetchClients = async () => {
  return await fetch(
    `${process.env.UNIFI_SCHEME}${process.env.UNIFI_DOMAIN}/proxy/network/integration/v1/sites/${process.env.UNIFI_SITE_ID}/clients?limit=100`,
    {
      headers: {
        "X-API-KEY": process.env.UNIFI_API_KEY,
      },
    },
  );
};

const fetchSleeping = async (name, users) => {
  if (
    !process.env.HOME_ASSISTANT_BASE_URL ||
    !process.env.HOME_ASSISTANT_API_KEY ||
    !users.sleepState
  ) {
    return false;
  }

  let sleepStateResp;
  try {
    sleepStateResp = await fetch(
      `${process.env.HOME_ASSISTANT_BASE_URL || "https://localhost:8123"}/api/states/${users.sleepState}`,
      {
        headers: {
          Authorization: `Bearer ${process.env.HOME_ASSISTANT_API_KEY}`,
        },
      },
    );
    sleepStateResp = await sleepStateResp.json();
  } catch (err) {
    console.error("Failed to fetch sleep state for", name, err);
  }
  return sleepStateResp?.state === "on";
};

const isDemoModeOn = async () => {
  if (
    !process.env.HOME_ASSISTANT_BASE_URL ||
    !process.env.HOME_ASSISTANT_API_KEY ||
    !process.env.HOME_ASSISTANT_DEMO_MODE
  ) {
    console.debug(`Skipping isDemoModeOne: One of the following is not set: HOME_ASSISTANT_BASE_URL (${process.env.HOME_ASSISTANT_BASE_URL}), HOME_ASSISTANT_API_KEY (${process.env.HOME_ASSISTANT_API_KEY ? "set" : "unset"}), HOME_ASSISTANT_DEMO_MODE ${process.env.HOME_ASSISTANT_DEMO_MODE}`)
    return false;
  }

  let isDemoModeOn;
  try {
    isDemoModeOn = await fetch(
      `${process.env.HOME_ASSISTANT_BASE_URL || "https://localhost:8123"}/api/states/${process.env.HOME_ASSISTANT_DEMO_MODE}`,
      {
        headers: {
          Authorization: `Bearer ${process.env.HOME_ASSISTANT_API_KEY}`,
        },
      },
    );
    isDemoModeOn = await isDemoModeOn.json();
  } catch (err) {
    console.error("Failed to demo mode state", err);
  }
  return isDemoModeOn?.state === "on";
};


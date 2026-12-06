 // ==========================================================
 // PART 1: RECEIVE SENSOR DATA FROM ESP32
 // ==========================================================

function doGet(e) {
  return handleResponse(e);
}

function doPost(e) {
  return handleResponse(e);
}

function handleResponse(e) {

  var lock = LockService.getScriptLock();

  if (!lock.tryLock(10000)) {
    return ContentService
      .createTextOutput(JSON.stringify({
        status: "error",
        message: "Server busy. Please try again."
      }))
      .setMimeType(ContentService.MimeType.JSON);
  }

  try {

    var ss = SpreadsheetApp.getActiveSpreadsheet();

    var sheet = ss.getSheetByName("SensorData");

    if (!sheet) {

      sheet = ss.insertSheet("SensorData");

      sheet.appendRow([
        "Timestamp",
        "Temperature",
        "Humidity",
        "Moisture",
        "Light",
        "Motion",
        "Distance"
      ]);

    }

    // Parse incoming data
    var payload;

    if (e && e.postData && e.postData.contents) {

      var content = e.postData.contents;

      try {
        payload = JSON.parse(content);
      } catch (error) {
        payload = e.parameter || {};
      }

    } else if (e && e.parameter) {

      payload = e.parameter;

    } else {

      return ContentService
        .createTextOutput(JSON.stringify({
          status: "error",
          message: "No data received"
        }))
        .setMimeType(ContentService.MimeType.JSON);

    }

    // Prepare sensor values
    var timestamp = new Date();

    var temperature =
      payload.temperature !== undefined
        ? parseFloat(payload.temperature)
        : "";

    var humidity =
      payload.humidity !== undefined
        ? parseFloat(payload.humidity)
        : "";

    var moisture =
      payload.moisture !== undefined
        ? parseFloat(payload.moisture)
        : "";

    var light =
      payload.light !== undefined
        ? parseFloat(payload.light)
        : "";

    var motion =
      payload.motion !== undefined
        ? payload.motion
        : "";

    var distance =
      payload.distance !== undefined
        ? parseFloat(payload.distance)
        : "";

    // Validate numeric sensor data
    if (
      payload.temperature !== undefined &&
      !Number.isFinite(temperature)
    ) {
      throw new Error("Invalid temperature value.");
    }

    var data = [
      timestamp,
      temperature,
      humidity,
      moisture,
      light,
      motion,
      distance
    ];

    // Save sensor data
    sheet.appendRow(data);

    SpreadsheetApp.flush();

    // Automatically generate forecast
    var forecastStatus = "updated";

    try {

      generateForecasts(true);

    } catch (forecastError) {

      forecastStatus = "failed";

      console.error(
        "Forecast error: " + forecastError.toString()
      );

    }

    return ContentService
      .createTextOutput(JSON.stringify({
        status: "success",
        timestamp: timestamp.toISOString(),
        forecast: forecastStatus
      }))
      .setMimeType(ContentService.MimeType.JSON);

  } catch (error) {

    return ContentService
      .createTextOutput(JSON.stringify({
        status: "error",
        message: error.toString()
      }))
      .setMimeType(ContentService.MimeType.JSON);

  } finally {

    lock.releaseLock();

  }

}


// ==========================================================
// PART 2: GOOGLE SHEETS MENU
// ==========================================================

function onOpen() {

  var ui = SpreadsheetApp.getUi();

  ui.createMenu("Sensor Data")
    .addItem("Generate Forecasts", "generateForecasts")
    .addItem("Clear All Data", "clearData")
    .addToUi();

}


// ==========================================================
// PART 3: CLEAR SENSOR DATA
// ==========================================================

function clearData() {

  var ss = SpreadsheetApp.getActiveSpreadsheet();

  var sheet = ss.getSheetByName("SensorData");

  if (!sheet) {

    SpreadsheetApp.getUi().alert(
      "SensorData sheet not found!"
    );

    return;

  }

  var lastRow = sheet.getLastRow();

  if (lastRow > 1) {

    sheet.deleteRows(2, lastRow - 1);

  }

  SpreadsheetApp.getUi().alert(
    "All sensor data has been cleared!"
  );

}


// ==========================================================
// PART 4: GENERATE 24-HOUR LINEAR REGRESSION FORECAST
// ==========================================================

function generateForecasts(silent) {

  var ss = SpreadsheetApp.getActiveSpreadsheet();

  var sensorSheet =
    ss.getSheetByName("SensorData");

  var forecastSheet =
    ss.getSheetByName("Forecasts");

  // Check SensorData
  if (!sensorSheet) {

    if (!silent) {
      SpreadsheetApp.getUi().alert(
        "SensorData sheet not found!"
      );
    }

    return;

  }

  // Create Forecasts sheet
  if (!forecastSheet) {

    forecastSheet =
      ss.insertSheet("Forecasts");

  }

  // Read sensor data
  var lastRow = sensorSheet.getLastRow();

  if (lastRow < 3) {

    if (!silent) {
      SpreadsheetApp.getUi().alert(
        "At least 2 sensor readings are required!"
      );
    }

    return;

  }

  var data = sensorSheet
    .getRange(2, 1, lastRow - 1, 2)
    .getValues();

  // Get latest 6 valid readings
  var validData = data.filter(function(row) {

    return row[0] instanceof Date &&
      !isNaN(row[0].getTime()) &&
      typeof row[1] === "number" &&
      Number.isFinite(row[1]);

  }).slice(-6);

  if (validData.length < 2) {

    if (!silent) {
      SpreadsheetApp.getUi().alert(
        "Not enough valid temperature readings!"
      );
    }

    return;

  }

  // Latest sensor timestamp
  var latestTimestamp =
    validData[validData.length - 1][0];

  var firstTimestamp =
    validData[0][0].getTime();

  // Convert timestamp into elapsed hours
  var x = validData.map(function(row) {

    return (
      row[0].getTime() - firstTimestamp
    ) / 3600000;

  });

  // Temperature values
  var y = validData.map(function(row) {

    return row[1];

  });

  // Linear Regression calculation
  var regression =
    calculateLinearRegression(x, y);

  var slope = regression.slope;

  var intercept = regression.intercept;

  var forecasts = [];

  // Generate 24-hour forecast
  for (var h = 1; h <= 24; h++) {

    var nextTimestamp = new Date(
      latestTimestamp.getTime() +
      h * 60 * 60 * 1000
    );

    var futureX =
      (nextTimestamp.getTime() - firstTimestamp)
      / 3600000;

    var forecastValue =
      intercept + slope * futureX;

    // Upper and Lower Bound
    var upperBound =
      forecastValue * 1.10;

    var lowerBound =
      forecastValue * 0.90;

    forecasts.push([
      nextTimestamp,
      forecastValue,
      upperBound,
      lowerBound
    ]);

  }

  // Clear old forecast values
  if (forecastSheet.getLastRow() > 1) {

    forecastSheet.getRange(
      2,
      1,
      forecastSheet.getLastRow() - 1,
      4
    ).clearContent();

  }

  // Add headers
  forecastSheet.getRange(1, 1, 1, 4)
    .setValues([[
      "Timestamp",
      "Forecasted Value",
      "Upper Bound",
      "Lower Bound"
    ]]);

  // Insert forecast data
  forecastSheet.getRange(
    2,
    1,
    forecasts.length,
    4
  ).setValues(forecasts);

  // Format timestamp
  forecastSheet.getRange(2, 1, 24, 1)
    .setNumberFormat("dd/MM/yyyy HH:mm");

  // Format temperature
  forecastSheet.getRange(2, 2, 24, 3)
    .setNumberFormat("0.000");

  SpreadsheetApp.flush();

  if (!silent) {

    SpreadsheetApp.getUi().alert(
      "24-hour Linear Regression forecast generated successfully!"
    );

  }

}


// ==========================================================
// PART 5: LINEAR REGRESSION ALGORITHM
// ==========================================================

function calculateLinearRegression(x, y) {

  var n = x.length;

  if (n < 2 || n !== y.length) {
    throw new Error("Invalid regression data.");
  }

  var sumX = 0;
  var sumY = 0;
  var sumXY = 0;
  var sumXX = 0;

  for (var i = 0; i < n; i++) {

    sumX += x[i];
    sumY += y[i];
    sumXY += x[i] * y[i];
    sumXX += x[i] * x[i];

  }

  var denominator =
    n * sumXX - sumX * sumX;

  if (Math.abs(denominator) < 1e-12) {

    throw new Error(
      "Unable to calculate Linear Regression."
    );

  }

  var slope =
    (n * sumXY - sumX * sumY) / denominator;

  var intercept =
    (sumY - slope * sumX) / n;

  return {

    slope: slope,

    intercept: intercept

  };

}



/************************************************************
 * BVI 3114 - Technology System Optimization 2
 * IoT Sensor Data Forecasting System
 * ESP32 + Google Sheets + SMA Forecast
 ************************************************************/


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

  // Wait for other processes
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

    // Always save sensor data in SensorData sheet
    var sheet = ss.getSheetByName("SensorData");

    // Create SensorData sheet if not found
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

    // Keep fixed column order
    var data = [
      timestamp,
      temperature,
      humidity,
      moisture,
      light,
      motion,
      distance
    ];

    // Insert sensor data
    sheet.appendRow(data);

    return ContentService
      .createTextOutput(JSON.stringify({
        status: "success",
        timestamp: timestamp.toString()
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

    sheet.deleteRows(
      2,
      lastRow - 1
    );

  }

  SpreadsheetApp.getUi().alert(
    "All sensor data has been cleared!"
  );

}


// ==========================================================
// PART 4: GENERATE 24-HOUR SMA FORECAST
// ==========================================================

function generateForecasts() {

  var ss = SpreadsheetApp.getActiveSpreadsheet();

  var sensorSheet =
    ss.getSheetByName("SensorData");

  var forecastSheet =
    ss.getSheetByName("Forecasts");

  // Check SensorData sheet
  if (!sensorSheet) {

    SpreadsheetApp.getUi().alert(
      "SensorData sheet not found!"
    );

    return;
  }

  // Create Forecasts sheet
  if (!forecastSheet) {

    forecastSheet =
      ss.insertSheet("Forecasts");

  }

  // Add headers
  forecastSheet
    .getRange(1, 1, 1, 4)
    .setValues([
      [
        "Timestamp",
        "Forecasted Value",
        "Upper Bound",
        "Lower Bound"
      ]
    ]);

  // Get sensor data
  var lastRow = sensorSheet.getLastRow();

  if (lastRow < 2) {

    SpreadsheetApp.getUi().alert(
      "Not enough sensor data!"
    );

    return;
  }

  // Read timestamp and temperature
  // Column A = Timestamp
  // Column B = Temperature

  var data = sensorSheet
    .getRange(
      2,
      1,
      lastRow - 1,
      2
    )
    .getValues();

  var timestamps = [];
  var temperatures = [];

  // Validate historical data
  for (var i = 0; i < data.length; i++) {

    var timestamp = data[i][0];

    var temperature =
      parseFloat(data[i][1]);

    if (
      timestamp instanceof Date &&
      !isNaN(timestamp.getTime()) &&
      isFinite(temperature)
    ) {

      timestamps.push(timestamp);

      temperatures.push(temperature);

    }

  }

  // Check valid data
  if (temperatures.length === 0) {

    SpreadsheetApp.getUi().alert(
      "No valid temperature data found!"
    );

    return;
  }

  // Calculate SMA using last 6 readings
  var forecastValue = calculateSMA(
    temperatures,
    6
  );

  // Get latest timestamp
  var lastTimestamp =
    timestamps[timestamps.length - 1];

  var forecasts = [];

  // Forecast next 24 hours
  for (var h = 1; h <= 24; h++) {

    // Next timestamp
    var nextTimestamp = new Date(
      lastTimestamp.getTime() +
      h * 60 * 60 * 1000
    );

    // Calculate upper and lower bounds
    var upperBound =
      forecastValue * 1.1;

    var lowerBound =
      forecastValue * 0.9;

    // Store forecast
    forecasts.push([
      nextTimestamp,
      forecastValue,
      upperBound,
      lowerBound
    ]);

  }

  // Clear previous forecast data
  if (forecastSheet.getLastRow() > 1) {

    forecastSheet
      .getRange(
        2,
        1,
        forecastSheet.getLastRow() - 1,
        4
      )
      .clearContent();

  }

  // Save new forecasts
  forecastSheet
    .getRange(
      2,
      1,
      forecasts.length,
      4
    )
    .setValues(forecasts);

  // Format timestamp
  forecastSheet
    .getRange(2, 1, 24, 1)
    .setNumberFormat(
      "dd/MM/yyyy HH:mm"
    );

  // Format temperature values
  forecastSheet
    .getRange(2, 2, 24, 3)
    .setNumberFormat("0.000");

  SpreadsheetApp.getUi().alert(
    "24-hour SMA forecast generated successfully!"
  );

}


// ==========================================================
// PART 5: SIMPLE MOVING AVERAGE (SMA)
// ==========================================================

function calculateSMA(values, windowSize) {

  // Use available data if less than 6 readings
  if (values.length < windowSize) {

    windowSize = values.length;

  }

  var sum = 0;

  // Calculate sum of last 6 readings
  for (
    var i = values.length - windowSize;
    i < values.length;
    i++
  ) {

    sum += values[i];

  }

  // Return average
  return sum / windowSize;

}

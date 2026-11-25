#include <WiFi.h>
#include <HTTPClient.h>
#include <ArduinoJson.h>
#include <DHT.h>
// WiFi credentials
const char* ssid = "amirah";
const char* password = "amirah08";
// Google Script ID - deploy as web app and get the URL
const char* scriptURL = "https://script.google.com/macros/s/AKfycbyn3dHesYmL_7273e5C0TNUSpGDz6XL6vRljkjB9M34sEY7VCXTKFW6N-pfbnh_omOHyg/exec";
// DHT sensor configuration
#define DHTPIN 16 // Digital pin connected to the DHT sensor
#define DHTTYPE DHT11 // DHT11 sensor type
DHT dht(DHTPIN, DHTTYPE);
// Send data every 10 minutes
const unsigned long sendInterval = 60000;
unsigned long previousMillis = 0;
void setup() {
 // Initialize serial communication
 Serial.begin(115200);
 delay(1000);
 Serial.println("ESP32 DHT11 Sensor Data Logger");
 
 // Initialize DHT sensor
 dht.begin();
 
 // Connect to WiFi
 WiFi.begin(ssid, password);
 Serial.print("Connecting to WiFi");
 while (WiFi.status() != WL_CONNECTED) {
 delay(500);
 Serial.print(".");
 }
 Serial.println();
 Serial.print("Connected to WiFi with IP: ");
 Serial.println(WiFi.localIP());
}
void loop() {
 unsigned long currentMillis = millis();
 
 // Check if it's time to send data
 if (currentMillis - previousMillis >= sendInterval) {
 previousMillis = currentMillis;
 
 // Read temperature and humidity
 float humidity = dht.readHumidity();
 float temperature = dht.readTemperature();
 
 
 // Validate sensor readings
 if (!validateSensorReading(temperature, humidity)) {
   Serial.println("Invalid sensor reading! Data not sent.");
   return;
 }
 
 Serial.print("Temperature: ");
 Serial.print(temperature);
 Serial.print("°C, Humidity: ");
 Serial.print(humidity);
 Serial.println("%");
 
 // Send data to Google Sheets
 sendDataToGoogleSheets(temperature, humidity);
 }
}


bool validateSensorReading(float temperature, float humidity) {
  // Check if sensor reading is valid
  if (isnan(temperature) || isnan(humidity)) {
    return false;
  }

  // DHT11 temperature range
  if (temperature < 0.0 || temperature > 50.0) {
    return false;
  }

  // DHT11 humidity range
  if (humidity < 20.0 || humidity > 90.0) {
    return false;
  }

  return true;
}

void sendDataToGoogleSheets(float temperature, float humidity) {
 // Check WiFi connection
 if (WiFi.status() != WL_CONNECTED) {
 Serial.println("WiFi not connected");
 return;
 }
 
 HTTPClient http;
 http.begin(scriptURL);
 http.addHeader("Content-Type", "application/json");
 
 // Create JSON data
 StaticJsonDocument<200> doc;
 doc["temperature"] = temperature;
 doc["humidity"] = humidity;
 
 String jsonString;
 serializeJson(doc, jsonString);
 
 // Send HTTP POST request
 int httpResponseCode = http.POST(jsonString);
 
 if (httpResponseCode > 0) {
 String response = http.getString();
 Serial.println("HTTP Response code: " + String(httpResponseCode));
 Serial.println("Response: " + response);
 } else {
 Serial.print("Error on sending POST: ");
 Serial.println(httpResponseCode);
 }
 
 http.end();
}
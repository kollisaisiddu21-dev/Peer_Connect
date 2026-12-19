import os
from selenium import webdriver
from selenium.webdriver.common.by import By
from selenium.webdriver.support.ui import WebDriverWait
from selenium.webdriver.support import expected_conditions as EC

SCREENSHOT_DIR = os.path.join(os.path.dirname(__file__), "screenshots")
os.makedirs(SCREENSHOT_DIR, exist_ok=True)

options = webdriver.ChromeOptions()
options.add_argument("--window-size=1366,768")

driver = webdriver.Chrome(options=options)

try:
    # Open the official Selenium practice form
    driver.get("https://www.selenium.dev/selenium/web/web-form.html")

    # Find the text box and enter student first name
    name_box = driver.find_element(By.NAME, "my-text")
    name_box.send_keys("Prathamesh")

    # Click the Submit button
    submit_button = driver.find_element(By.CSS_SELECTOR, "button")
    submit_button.click()

    # Wait until the result message appears
    message = WebDriverWait(driver, 10).until(
        EC.visibility_of_element_located((By.ID, "message"))
    )

    # Verify the expected result
    assert message.text == "Received!", (
        f"Test failed. Actual message: {message.text}"
    )

    driver.save_screenshot(os.path.join(SCREENSHOT_DIR, "practice_form_result.png"))
    print("TEST PASSED: Form submitted and success message verified.")
finally:
    # Close the browser even if an error occurs
    driver.quit()

# Loon Music Writing

### Overview
This web app is a javascript based single page application that allows the user to write songs and store them in the web broswer cache, and download them to their device. The app is just an engine to create the file. 

### Web Music Writer Engine
The application builds out songs as a json object with fields for all high level song structure, a field for the actual notation as an array of objects. The app will build these json structures out through the user interface and use a js service to display it. 

The user should be able to:
- user can write notes, silences, etc onto a music staff
- user can set rhythym, key, etc.
- user can name the song
- user can add lyrics above measures
- user can add and remove measures
- export the file as a json file of the whole song to input into the engine for display
- export the song as a PDF or print file


### Music Learning Engine
This part of the application should teach music theory. I want it to have topics, and sub topics. We should have a json object of topics and lessons in each and ways for the user to practice each section. 
